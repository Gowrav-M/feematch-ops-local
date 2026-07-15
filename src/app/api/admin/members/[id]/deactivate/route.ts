import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireSession, audit, tenant, requirePermission } from '@/lib/session'
import { handleApiError } from '@/lib/api-handler'
import { ForbiddenError } from '@/lib/permissions'

export const dynamic = 'force-dynamic'

/**
 * POST /api/admin/members/[id]/deactivate
 *
 * Admin+ only. Deactivates the targeted membership (sets `active=false`).
 * Also increments the target user's `sessionVersion` so their existing
 * JWTs are immediately revoked — they cannot continue to read tenant
 * data after being removed from the org.
 *
 * The actor must belong to the SAME organisation as the target membership
 * (you cannot deactivate a user in an org you don't administer).
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireSession()
    requirePermission(ctx, 'users.manage')
    const orgId = tenant(ctx)
    const { id } = await params

    const membership = await db.organizationMember.findFirst({
      where: { id, organizationId: orgId },
      include: { user: { select: { id: true, name: true, email: true, sessionVersion: true } } },
    })
    if (!membership) {
      return NextResponse.json({ error: 'membership not found' }, { status: 404 })
    }
    // Cannot deactivate the last owner of an org.
    if (membership.role === 'owner') {
      const ownerCount = await db.organizationMember.count({
        where: { organizationId: orgId, role: 'owner', active: true },
      })
      if (ownerCount <= 1) {
        return NextResponse.json(
          { error: 'cannot deactivate the last owner of an organization' },
          { status: 400 }
        )
      }
    }
    // Cannot deactivate yourself.
    if (membership.userId === ctx.userId) {
      return NextResponse.json({ error: 'cannot deactivate your own membership' }, { status: 400 })
    }

    const before = {
      active: membership.active,
      role: membership.role,
      sessionVersion: membership.user.sessionVersion,
    }

    // Atomically deactivate the membership AND bump the user's
    // sessionVersion — every existing JWT for them is now invalid.
    const [updatedMembership, updatedUser] = await db.$transaction([
      db.organizationMember.update({
        where: { id: membership.id },
        data: { active: false },
      }),
      db.user.update({
        where: { id: membership.user.id },
        data: { sessionVersion: { increment: 1 } },
        select: { sessionVersion: true },
      }),
    ])

    await audit(ctx, {
      action: 'admin.member.deactivate',
      entityType: 'organizationMember',
      entityId: updatedMembership.id,
      before,
      after: {
        active: updatedMembership.active,
        sessionVersion: updatedUser.sessionVersion,
      },
    })

    return NextResponse.json({
      ok: true,
      membershipId: updatedMembership.id,
      userId: membership.user.id,
      sessionVersion: updatedUser.sessionVersion,
    })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    if (e instanceof ForbiddenError) {
      return NextResponse.json({ error: 'forbidden' }, { status: 403 })
    }
    throw e
  }
}
