import { db } from '@/lib/db'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'

export type Role = 'owner' | 'admin' | 'accountant' | 'reviewer' | 'read_only'

export const ROLE_RANK: Record<Role, number> = {
  read_only: 0,
  reviewer: 1,
  accountant: 2,
  admin: 3,
  owner: 4,
}

export interface SessionContext {
  sessionId: string
  userId: string
  userName: string
  userEmail: string
  organizationId: string
  organizationName: string
  isDemo: boolean
  role: Role
}

/**
 * Get the current session from the fm_session cookie.
 * In a real app this would validate a signed JWT. For this MVP we store the
 * session id and look it up. If no session, we auto-provision a demo session
 * so the operational product is immediately usable (no decorative landing).
 */
export async function getSession(): Promise<SessionContext | null> {
  const cookieStore = await cookies()
  const sessionId = cookieStore.get('fm_session')?.value
  if (!sessionId) return null
  const session = await db.session.findUnique({
    where: { id: sessionId, active: true },
    include: {
      user: { include: { memberships: true } },
      organization: true,
    },
  })
  if (!session) return null
  if (session.expiresAt < new Date()) return null
  return {
    sessionId: session.id,
    userId: session.userId,
    userName: session.user.name || session.user.email,
    userEmail: session.user.email,
    organizationId: session.organizationId,
    organizationName: session.organization.name,
    isDemo: session.organization.isDemo,
    role: session.role as Role,
  }
}

/**
 * Require a session for an API route. Auto-provisions a demo session if none
 * exists (operational product is immediately usable — no decorative landing).
 */
export async function requireSession(): Promise<SessionContext> {
  const ctx = await getSession()
  if (ctx) return ctx
  // Auto-provision demo session as fallback
  const { db } = await import('@/lib/db')
  const user = await db.user.findUnique({ where: { email: 'owner@demo.feematch.in' } })
  const org = await db.organization.findUnique({ where: { id: 'org_demo_brightminds' } })
  if (!user || !org) throw new Error('demo data not seeded')
  const session = await db.session.create({
    data: { userId: user.id, organizationId: org.id, role: 'owner', expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30) },
  })
  const c = await cookies()
  c.set('fm_session', session.id, { httpOnly: true, sameSite: 'lax', maxAge: 60 * 60 * 24 * 30, path: '/' })
  return {
    sessionId: session.id,
    userId: user.id,
    userName: user.name || user.email,
    userEmail: user.email,
    organizationId: org.id,
    organizationName: org.name,
    isDemo: org.isDemo,
    role: 'owner',
  }
}

export class ForbiddenError extends Error {
  status = 403
  constructor(public required: Role, public your: Role) {
    super(`forbidden: requires ${required}, you are ${your}`)
  }
}

export function requireRole(ctx: SessionContext, min: Role) {
  if (ROLE_RANK[ctx.role] < ROLE_RANK[min]) {
    throw new ForbiddenError(min, ctx.role)
  }
}

/**
 * Tenant-scoped database access. All tenant tables carry organizationId.
 * This helper returns the organizationId to inject into every where-clause.
 * (Application-level RLS equivalent.)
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
    return v
  })) as T
}

export const inr = (n: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(n || 0)

export const inrSigned = (n: number) =>
  (n < 0 ? '-' : '') + inr(Math.abs(n))
