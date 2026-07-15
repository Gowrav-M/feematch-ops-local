import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireSession, audit, tenant, requirePermission } from '@/lib/session'
import { parseBody, apiError } from '@/lib/validation'
import { z } from 'zod'
import crypto from 'crypto'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

/**
 * POST /api/auth/invite
 *
 * Admin+ only. Generates a single-use invitation token for a new member.
 * The raw token is returned ONCE (only the SHA-256 hash is stored). The
 * inviting admin is responsible for delivering it to the invitee.
 *
 * 7-day expiry. Validates email format, role is one of the 6 canonical
 * roles, and the invitee is not already a member.
 */
const inviteSchema = z.object({
  email: z.string().email().max(255).transform((s) => s.trim().toLowerCase()),
  role: z.enum(['owner', 'admin', 'finance_manager', 'operator', 'viewer', 'auditor']),
})

function sha256Hex(s: string): string {
  return crypto.createHash('sha256').update(s).digest('hex')
}

export async function POST(req: Request) {
  try {
    const ctx = await requireSession()
    requirePermission(ctx, 'users.manage')
    const orgId = tenant(ctx)

    const body = await req.json().catch(() => null)
    if (!body) return apiError('invalid JSON body', 400)
    const parsed = parseBody(inviteSchema, body)
    if (!parsed.ok) return parsed.response
    const { email, role } = parsed.value

    // Reject if user is already a member of this org.
    const existingUser = await db.user.findUnique({
      where: { email },
      include: { memberships: { where: { organizationId: orgId } } },
    })
    if (existingUser && existingUser.memberships.length > 0) {
      return apiError('user is already a member of this organization', 409)
    }

    // 32 random bytes hex = 64 chars. Cryptographically secure.
    const token = crypto.randomBytes(32).toString('hex')
    const tokenHash = sha256Hex(token)
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) // 7 days

    const invitation = await db.invitation.create({
      data: {
        organizationId: orgId,
        email,
        role,
        tokenHash,
        invitedBy: ctx.userId,
        expiresAt,
      },
      select: { id: true, expiresAt: true },
    })

    await audit(ctx, {
      action: 'auth.invite.create',
      entityType: 'invitation',
      entityId: invitation.id,
      after: { email, role, expiresAt: expiresAt.toISOString() },
    })

    // Token is returned ONCE. Only the hash is persisted.
    return NextResponse.json({
      ok: true,
      invitationId: invitation.id,
      token,
      expiresAt: invitation.expiresAt,
      email,
      role,
    })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
