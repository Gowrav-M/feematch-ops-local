import { NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { db } from '@/lib/db'
import { requireSession, audit } from '@/lib/session'
import { parseBody, apiError } from '@/lib/validation'
import { z } from 'zod'
import { rateLimit, retryAfterSeconds } from '@/lib/rate-limiter'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

/**
 * POST /api/auth/change-password
 *
 * Authenticated password change. Verifies the current password, hashes the
 * new password, updates `passwordHash` AND increments `sessionVersion`.
 *
 * The sessionVersion bump revokes every other JWT issued for this user
 * (they all carry the old version → next request sees a mismatch → 401).
 *
 * Rate-limited per IP: 5 attempts / 15 min.
 */
const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(256),
  newPassword: z.string().min(8).max(256),
})

function clientIp(req: Request): string {
  const xff = req.headers.get('x-forwarded-for')
  if (xff) return xff.split(',')[0]!.trim()
  return req.headers.get('x-real-ip') || 'unknown'
}

export async function POST(req: Request) {
  try {
    const ctx = await requireSession()
    const ip = clientIp(req)

    // Rate-limit per IP (defense against credential stuffing on this route).
    const rl = rateLimit(`change-password:${ip}`, 5, 15 * 60 * 1000)
    if (!rl.ok) {
      return NextResponse.json(
        { error: 'too many attempts', retryAfter: retryAfterSeconds(rl.resetAt) },
        { status: 429, headers: { 'Retry-After': String(retryAfterSeconds(rl.resetAt)) } }
      )
    }

    const body = await req.json().catch(() => null)
    if (!body) return apiError('invalid JSON body', 400)
    const parsed = parseBody(changePasswordSchema, body)
    if (!parsed.ok) return parsed.response
    const { currentPassword, newPassword } = parsed.value

    const user = await db.user.findUnique({
      where: { id: ctx.userId },
      select: { id: true, passwordHash: true, sessionVersion: true },
    })
    if (!user || !user.passwordHash) {
      return apiError('user not found', 404)
    }

    const ok = await bcrypt.compare(currentPassword, user.passwordHash)
    if (!ok) {
      return NextResponse.json({ error: 'current password is incorrect' }, { status: 401 })
    }
    if (currentPassword === newPassword) {
      return apiError('new password must differ from current password', 400)
    }

    const newHash = await bcrypt.hash(newPassword, 12)

    // Atomically update the hash AND bump the sessionVersion — every
    // other JWT for this user is now invalid.
    const before = { sessionVersion: user.sessionVersion }
    const updated = await db.user.update({
      where: { id: user.id },
      data: {
        passwordHash: newHash,
        sessionVersion: { increment: 1 },
      },
      select: { sessionVersion: true },
    })

    await audit(ctx, {
      action: 'auth.password_change',
      entityType: 'user',
      entityId: ctx.userId,
      before,
      after: { sessionVersion: updated.sessionVersion },
      ipAddress: ip,
    })

    return NextResponse.json({ ok: true, sessionVersion: updated.sessionVersion })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
