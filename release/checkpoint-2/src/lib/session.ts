/**
 * FeeMatch Ops — Session helpers (Checkpoint 2).
 *
 * Session is now a NextAuth JWT (no DB Session table). Every call to
 * `requireSession()` re-validates the user's active membership from the
 * database — this addresses the H1 "session role staleness" finding
 * (revoked memberships take effect on the next API call, not after 30d).
 *
 * The auto-provisioned demo session (Critical Vulnerability C1) is GONE.
 * Anonymous requests get `null` from `getSession()` and the API route
 * returns 401.
 *
 * `requireSession()` returns a `SessionContext` whose shape is unchanged
 * from Checkpoint 1 so existing route handlers continue to compile.
 */

import { db } from '@/lib/db'
import type { Decimal } from '@prisma/client/runtime/library'
import {
  normalizeRole,
  UnauthorizedError,
  ForbiddenError,
  requireRole,
  requirePermission,
  hasPermission,
  type Permission,
  type Role,
} from '@/lib/permissions'

// Re-export the canonical auth-error classes so routes that import from
// `@/lib/session` and routes that import from `@/lib/org-context` share the
// SAME class identity. This is required for `handleApiError`'s
// `instanceof UnauthorizedError` check to work uniformly — otherwise the
// pre-Checkpoint-2 routes that call `requireSession()` would throw an error
// of a different class and bubble up as 500 instead of 401.
export type { Role, Permission } from '@/lib/permissions'
export {
  UnauthorizedError,
  ForbiddenError,
  requireRole,
  requirePermission,
  hasPermission,
} from '@/lib/permissions'

export interface SessionContext {
  sessionId: string // sub from JWT — kept for audit-log continuity
  userId: string
  userName: string
  userEmail: string
  organizationId: string
  organizationName: string
  isDemo: boolean
  role: Role
  permissions: readonly string[]
}

/**
 * Read the NextAuth session and resolve the user's active membership in
 * their current organisation. Returns `null` if:
 *   - there is no session (unauthenticated)
 *   - the user is deactivated
 *   - the user has no active membership in the current organisation
 *
 * The current organisation is the one stored in the JWT (set at login
 * or via POST /api/session org-switch). We re-read the membership from
 * the database on every call — this is by design.
 */
export async function getSession(): Promise<SessionContext | null> {
  const { getServerSession } = await import('@/lib/auth')
  const naSession = await getServerSession()
  if (!naSession?.user?.id || !naSession.user.email) return null

  const organizationId = (naSession.user as { organizationId?: string }).organizationId
  if (!organizationId) return null

  // Re-validate the membership from the DB (defense-in-depth).
  const membership = await db.organizationMember.findFirst({
    where: {
      userId: naSession.user.id,
      organizationId,
      active: true,
      user: { active: true },
    },
    include: { organization: true, user: true },
  })
  if (!membership) return null

  const role = normalizeRole(membership.role)
  // Lazy-import to avoid a circular dependency at module load.
  const { rolePermissions } = await import('@/lib/permissions')
  return {
    sessionId: naSession.user.id, // for audit-log continuity
    userId: membership.userId,
    userName: membership.user.name || membership.user.email,
    userEmail: membership.user.email,
    organizationId: membership.organizationId,
    organizationName: membership.organization.name,
    isDemo: membership.organization.isDemo,
    role,
    permissions: rolePermissions(role),
  }
}

/**
 * Require an authenticated, active session for an API route.
 * Throws `UnauthorizedError` (from `@/lib/permissions`) if there is no
 * session — `handleApiError` converts this into a 401 response.
 * (This replaces the Checkpoint 1 behaviour of auto-provisioning a demo
 * owner session — Critical Vulnerability C1.)
 */
export async function requireSession(): Promise<SessionContext> {
  const ctx = await getSession()
  if (!ctx) throw new UnauthorizedError()
  return ctx
}

/**
 * Tenant-scoped database access. All tenant tables carry organizationId.
 * This helper returns the organizationId to inject into every where-clause.
 * (Application-level RLS equivalent — see docs/checkpoint-2/TENANT_ISOLATION.md.)
 */
export function tenant(ctx: SessionContext) {
  return ctx.organizationId
}

/**
 * Audit log writer. Append-only. Every financial/system action must call this.
 */
export async function audit(
  ctx: SessionContext,
  params: {
    action: string
    entityType: string
    entityId?: string
    before?: unknown
    after?: unknown
    ipAddress?: string
  }
) {
  await db.auditLog.create({
    data: {
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      actorName: ctx.userName,
      actorRole: ctx.role,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      before: params.before ? JSON.stringify(params.before) : null,
      after: params.after ? JSON.stringify(params.after) : null,
      ipAddress: params.ipAddress || null,
    },
  })
}

/** JSON helper that handles Date / BigInt / Decimal for Prisma rows. */
export function serialize<T>(row: T): T {
  return JSON.parse(JSON.stringify(row, (_k, v) => {
    if (typeof v === 'bigint') return v.toString()
    if (v instanceof Date) return v.toISOString()
    // Prisma Decimal objects have a toJSON that returns a string — convert to number.
    if (v && typeof v === 'object' && typeof (v as Decimal).toFixed === 'function') {
      return Number((v as Decimal).toString())
    }
    return v
  })) as T
}

/**
 * Indian Rupee formatting (server-side). Accepts Prisma Decimal, number,
 * or string. Mirrors the client-side `inr()` in src/lib/api.ts.
 */
export function inr(amount: Decimal | number | string | null | undefined): string {
  if (amount === null || amount === undefined) return '₹0'
  const n = typeof amount === 'object' && amount?.toNumber ? amount.toNumber() : Number(amount)
  if (!isFinite(n) || isNaN(n)) return '₹0'
  return '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 0 })
}

export const inrSigned = (amount: Decimal | number | string | null | undefined) => {
  if (amount === null || amount === undefined) return '₹0'
  const n = typeof amount === 'object' && amount?.toNumber ? amount.toNumber() : Number(amount)
  if (!isFinite(n) || isNaN(n)) return '₹0'
  return (n < 0 ? '-' : '') + inr(Math.abs(n))
}

/** Convert a Prisma Decimal / number / string to a JS number for arithmetic.
 *  Re-exported here so routes that import from @/lib/session get it too. */
export function num(amount: Decimal | number | string | null | undefined): number {
  if (amount === null || amount === undefined) return 0
  if (typeof amount === 'number') return amount
  if (typeof amount === 'string') return Number(amount) || 0
  return amount.toNumber()
}
