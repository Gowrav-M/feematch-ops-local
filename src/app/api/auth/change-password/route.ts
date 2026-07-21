import { NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { db } from '@/lib/db'
import { requireSession, audit } from '@/lib/session'
import { parseBody, apiError } from '@/lib/validation'
import { z } from 'zod'
import { rateLimitLogin, getClientIp } from '@/lib/rate-limiter'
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
 * Rate-limited per IP + email: 5 attempts / 15 min.
 */
const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(256),
  newPassword: z.string().min(8).max(256),
})

function retryAfter(resetAt: number): number {
  return Math.max(1, Math.ceil((resetAt - Date.now()) / 1000))
}

export async function POST(req: Request) {
  try {
    const ctx = await requireSession()
    const ip = getClientIp(req.headers)

    // Rate-limit: reuse the login limiter (5 per 15 min per email+IP)
    const rl = await rateLimitLogin(ctx.userEmail, ip)
    if (!rl.ok) {
      const ra = retryAfter(rl.resetAt)
      return NextResponse.json(
        { error: 'too many attempts', retryAfter: ra },
        { status: 429, headers: { 'Retry-After': String(ra) } }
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
