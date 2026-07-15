import { NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { db } from '@/lib/db'
import { parseBody, apiError } from '@/lib/validation'
import { z } from 'zod'
import crypto from 'crypto'
import { rateLimit, retryAfterSeconds } from '@/lib/rate-limiter'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

/**
 * POST /api/auth/accept-invitation
 *
 * Public endpoint (no session) — accepts a raw invitation token, the
 * invitee's display name, and their chosen password.
 *
 * Rejects if: token not found, already accepted, or expired.
 * On success: creates the user (if new) or links to an existing user,
 * creates the OrganizationMember, marks invitation as accepted.
 *
 * Rate-limited per IP: 5 / 15 min (defends against token brute-force).
 */
const acceptSchema = z.object({
  token: z.string().min(1).max(256),
  name: z.string().min(1).max(120),
  password: z.string().min(8).max(256),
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
    const rl = rateLimit(`accept-invite:${ip}`, 5, 15 * 60 * 1000)
    if (!rl.ok) {
      return NextResponse.json(
        { error: 'too many attempts', retryAfter: retryAfterSeconds(rl.resetAt) },
        { status: 429, headers: { 'Retry-After': String(retryAfterSeconds(rl.resetAt)) } }
      )
    }

    const body = await req.json().catch(() => null)
    if (!body) return apiError('invalid JSON body', 400)
    const parsed = parseBody(acceptSchema, body)
    if (!parsed.ok) return parsed.response
    const { token, name, password } = parsed.value

    const tokenHash = sha256Hex(token)
    const invitation = await db.invitation.findUnique({
      where: { tokenHash },
    })
    if (!invitation) return apiError('invalid or unknown invitation token', 404)
    if (invitation.acceptedAt) {
      return apiError('invitation already accepted', 409)
    }
    if (invitation.expiresAt < new Date()) {
      return apiError('invitation has expired', 410)
    }

    const passwordHash = await bcrypt.hash(password, 12)

    // Upsert the user — an invitation may target an email that already
    // has an account (e.g. already in another org). We never overwrite an
    // existing passwordHash; only set it for newly-created users.
    const user = await db.user.upsert({
      where: { email: invitation.email },
      update: {
        name: name,
        active: true,
      },
      create: {
        email: invitation.email,
        name,
        passwordHash,
        emailVerified: new Date(),
        active: true,
      },
    })

    // Idempotent membership creation: if the user already has a membership
    // in this org (e.g. from a previous invitation), re-activate it.
    const existingMembership = await db.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId: invitation.organizationId,
          userId: user.id,
        },
      },
    })
    if (existingMembership) {
      await db.organizationMember.update({
        where: { id: existingMembership.id },
        data: { role: invitation.role, active: true },
      })
    } else {
      await db.organizationMember.create({
        data: {
          organizationId: invitation.organizationId,
          userId: user.id,
          role: invitation.role,
          active: true,
        },
      })
    }

    await db.invitation.update({
      where: { id: invitation.id },
      data: {
        acceptedAt: new Date(),
        acceptedBy: user.id,
      },
    })

    await db.auditLog.create({
      data: {
        organizationId: invitation.organizationId,
        actorId: user.id,
        actorName: user.name || user.email,
        actorRole: invitation.role,
        action: 'auth.invite.accept',
        entityType: 'invitation',
        entityId: invitation.id,
        after: JSON.stringify({ email: invitation.email, role: invitation.role, userId: user.id }),
        ipAddress: ip,
      },
    })

    return NextResponse.json({
      ok: true,
      userId: user.id,
      organizationId: invitation.organizationId,
      role: invitation.role,
    })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
