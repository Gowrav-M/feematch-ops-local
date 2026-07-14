/**
 * FeeMatch Ops — Organisation context (Checkpoint 2, Part D).
 *
 * The single entry point for tenant-scoped API routes. Replaces the
 * Checkpoint 1 pattern of `requireSession() + tenant(ctx)` with one call
 * that also returns the resolved permissions.
 *
 * CRITICAL: this module NEVER accepts `organizationId` from the request
 * body. The org is always derived from the signed JWT, then re-validated
 * against the OrganizationMember table on every call.
 */

import { db } from '@/lib/db'
import { getServerSession } from '@/lib/auth'
import {
  normalizeRole,
  rolePermissions,
  UnauthorizedError,
  type Permission,
  type Role,
} from '@/lib/permissions'

// Re-export so callers that import from `@/lib/org-context` still resolve
// to the SAME class identity as those that import from `@/lib/permissions`
// or `@/lib/session`.
export { UnauthorizedError } from '@/lib/permissions'

export class ForbiddenError extends Error {
  status = 403
  constructor(public required: Permission | string, public role: string) {
    super(`forbidden: requires ${required}, you are ${role}`)
  }
  /** Legacy alias for pre-Checkpoint-2 routes that read `e.your`. */
  get your(): string {
    return this.role
  }
}

export interface OrganisationContext {
  user: { id: string; email: string; name: string | null }
  organization: { id: string; name: string; isDemo: boolean }
  membership: { id: string; role: string; active: boolean }
  role: Role
  permissions: readonly Permission[]
  /** Convenience aliases for existing route handlers. */
  sessionId: string
  userId: string
  userName: string
  userEmail: string
  organizationId: string
  organizationName: string
  isDemo: boolean
}

/**
 * Require an authenticated session with an active membership in the
 * current organisation. Throws `UnauthorizedError` (401) if there is no
 * session or `ForbiddenError` (403) if the user has no active membership.
 */
export async function requireOrganisationContext(): Promise<OrganisationContext> {
  const naSession = await getServerSession()
  if (!naSession?.user?.id || !naSession.user.email) throw new UnauthorizedError()

  const organizationId = (naSession.user as { organizationId?: string }).organizationId
  if (!organizationId) throw new UnauthorizedError()

  const membership = await db.organizationMember.findFirst({
    where: {
      userId: naSession.user.id,
      organizationId,
      active: true,
      user: { active: true },
    },
    include: { organization: true, user: true },
  })
  if (!membership) throw new ForbiddenError('active membership', 'none')

  const role = normalizeRole(membership.role)
  return {
    user: {
      id: membership.userId,
      email: membership.user.email,
      name: membership.user.name,
    },
    organization: {
      id: membership.organizationId,
      name: membership.organization.name,
      isDemo: membership.organization.isDemo,
    },
    membership: {
      id: membership.id,
      role: membership.role,
      active: membership.active,
    },
    role,
    permissions: rolePermissions(role),
    sessionId: naSession.user.id,
    userId: membership.userId,
    userName: membership.user.name || membership.user.email,
    userEmail: membership.user.email,
    organizationId: membership.organizationId,
    organizationName: membership.organization.name,
    isDemo: membership.organization.isDemo,
  }
}

/** Convenience: throw ForbiddenError if the context lacks `permission`. */
export function requirePermission(ctx: OrganisationContext, permission: Permission): void {
  if (!ctx.permissions.includes(permission)) {
    throw new ForbiddenError(permission, ctx.role)
  }
}

/**
 * Switch the active organisation for the current session. Verifies the
 * user has an active membership in the target org before issuing a new
 * JWT (via NextAuth's `update` mechanism).
 *
 * Returns the new role + org id, or throws if the user is not a member.
 */
export async function switchOrganisation(
  userId: string,
  targetOrganizationId: string
): Promise<{ organizationId: string; role: Role }> {
  const membership = await db.organizationMember.findFirst({
    where: {
      userId,
      organizationId: targetOrganizationId,
      active: true,
      user: { active: true },
    },
  })
  if (!membership) {
    throw new ForbiddenError('active membership in target org', 'none')
  }
  return {
    organizationId: membership.organizationId,
    role: normalizeRole(membership.role),
  }
}
