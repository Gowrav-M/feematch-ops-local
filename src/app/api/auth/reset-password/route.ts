import { NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { db } from '@/lib/db'
import { parseBody, apiError } from '@/lib/validation'
import { z } from 'zod'
import crypto from 'crypto'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

/**
 * POST /api/auth/reset-password
 *
 * Accepts `{ token, password }`. Hashes the token, looks up the
 * PasswordReset row by `tokenHash`.
 *
 * Rejects if: not found, already used (`usedAt != null`), or expired.
 *
 * On success: updates the user's `passwordHash`, increments
 * `sessionVersion` (invalidating every other session), marks the reset
 * as used.
 */
const resetSchema = z.object({
  token: z.string().min(1).max(256),
  password: z.string().min(8).max(256),
})

function sha256Hex(s: string): string {
  return crypto.createHash('sha256').update(s).digest('hex')
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null)
    if (!body) return apiError('invalid JSON body', 400)
    const parsed = parseBody(resetSchema, body)
    if (!parsed.ok) return parsed.response
    const { token, password } = parsed.value

    const tokenHash = sha256Hex(token)
    const reset = await db.passwordReset.findUnique({
      where: { tokenHash },
      include: { user: { select: { id: true, active: true, sessionVersion: true } } },
    })
    if (!reset) return apiError('invalid or unknown reset token', 404)
    if (reset.usedAt) {
      return apiError('reset token already used', 409)
    }
    if (reset.expiresAt < new Date()) {
      return apiError('reset token has expired', 410)
    }
    if (!reset.user || !reset.user.active) {
      return apiError('account is not active', 403)
    }

    const newHash = await bcrypt.hash(password, 12)

    // Atomically update the password AND bump sessionVersion — every
    // pre-existing JWT for this user is now invalid.
    const [updatedUser] = await db.$transaction([
      db.user.update({
        where: { id: reset.user.id },
        data: {
          passwordHash: newHash,
          sessionVersion: { increment: 1 },
        },
        select: { id: true, sessionVersion: true },
      }),
      db.passwordReset.update({
        where: { id: reset.id },
        data: { usedAt: new Date() },
      }),
    ])

    // AuditLog.organizationId is NOT NULL — attach the audit row to the
    // user's first active membership org (password reset is user-scoped,
    // but every audit row must be tenant-attached).
    const membership = await db.organizationMember.findFirst({
      where: { userId: updatedUser.id, active: true },
      select: { organizationId: true },
    })
    if (membership) {
      await db.auditLog.create({
        data: {
          organizationId: membership.organizationId,
          actorId: updatedUser.id,
          actorName: 'self',
          actorRole: 'self',
          action: 'auth.password_reset',
          entityType: 'user',
          entityId: updatedUser.id,
          after: JSON.stringify({ sessionVersion: updatedUser.sessionVersion }),
        },
      })
    }

    return NextResponse.json({ ok: true })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
