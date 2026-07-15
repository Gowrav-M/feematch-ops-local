import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { parseBody, apiError } from '@/lib/validation'
import { z } from 'zod'
import crypto from 'crypto'
import { rateLimit, retryAfterSeconds } from '@/lib/rate-limiter'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

/**
 * POST /api/auth/request-reset
 *
 * Accepts `{ email }`. ALWAYS returns 200 OK — never leaks whether the
 * email exists in the system. If the user does exist and is active, a
 * random 32-byte token is generated, hashed (sha256), and stored in
 * `PasswordReset` with a 1-hour expiry.
 *
 * The raw token is NOT returned — in production it would be sent via
 * out-of-band email. (In development, callers can read it from the DB
 * by looking up the latest PasswordReset row for that user — this is
 * how our integration tests verify the flow.)
 *
 * Rate-limited per IP: 3 / hour (defends against enumeration).
 */
const requestResetSchema = z.object({
  email: z.string().email().max(255).transform((s) => s.trim().toLowerCase()),
})

function sha256Hex(s: string): string {
  return crypto.createHash('sha256').update(s).digest('hex')
}

function clientIp(req: Request): string {
  const xff = req.headers.get('x-forwarded-for')
  if (xff) return xff.split(',')[0]!.trim()
  return req.headers.get('x-real-ip') || 'unknown'
}

export async function POST(req: Request) {
  try {
    const ip = clientIp(req)
    const rl = rateLimit(`request-reset:${ip}`, 3, 60 * 60 * 1000)
    if (!rl.ok) {
      return NextResponse.json(
        { error: 'too many attempts', retryAfter: retryAfterSeconds(rl.resetAt) },
        { status: 429, headers: { 'Retry-After': String(retryAfterSeconds(rl.resetAt)) } }
      )
    }

    const body = await req.json().catch(() => null)
    if (!body) return apiError('invalid JSON body', 400)
    const parsed = parseBody(requestResetSchema, body)
    if (!parsed.ok) return parsed.response
    const { email } = parsed.value

    // Always 200 — never leak whether the email exists.
    const user = await db.user.findUnique({
      where: { email },
      select: { id: true, active: true },
    })
    if (user && user.active) {
      const token = crypto.randomBytes(32).toString('hex')
      const tokenHash = sha256Hex(token)
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000) // 1 hour
      await db.passwordReset.create({
        data: { userId: user.id, tokenHash, expiresAt },
      })
    }

    return NextResponse.json({ ok: true })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
