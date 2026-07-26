/**
 * FeeMatch Ops — Roles and Permissions (Checkpoint 2).
 *
 * 6 roles: owner | admin | finance_manager | operator | viewer | auditor
 * 17 permissions covering all tenant-scoped actions.
 *
 * The permission matrix is the single source of truth — every API route
 * must call `requirePermission(ctx, '<permission>')` before mutating or
 * returning tenant data.
 *
 * For backward compatibility with pre-CheckPoint-2 routes that still call
 * `requireRole(ctx, 'accountant')`, we accept the legacy role names and
 * map them: accountant→finance_manager, reviewer→operator, read_only→viewer.
 */

import type { SessionContext } from '@/lib/session'

// ───────────────────────── Auth errors ─────────────────────────
//
// The canonical `UnauthorizedError` (401) and `ForbiddenError` (403) live
// here — in the lowest-level module of the auth stack — so every consumer
// (`session.ts`, `org-context.ts`, `api-handler.ts`) shares the same class
// identity. This is required for `handleApiError`'s `instanceof` checks to
// work uniformly regardless of which entry point a route uses.

export class UnauthorizedError extends Error {
  status = 401
}

// ───────────────────────── Roles ─────────────────────────

export const ROLES = [
  'owner',
  'admin',
  'finance_manager',
  'operator',
  'viewer',
  'auditor',
] as const
export type Role = (typeof ROLES)[number]

/**
 * Map any legacy role name (accountant, reviewer, read_only) to the new
 * 6-role system. Unknown values default to `viewer` (least privilege).
 */
export function normalizeRole(role: string | null | undefined): Role {
  switch (role) {
    case 'owner':
    case 'admin':
    case 'finance_manager':
    case 'operator':
    case 'viewer':
    case 'auditor':
      return role
    case 'accountant':
      return 'finance_manager'
    case 'reviewer':
      return 'operator'
    case 'read_only':
    case 'readonly':
    case null:
    case undefined:
    case '':
      return 'viewer'
    default:
      // Unknown role strings are treated as least-privilege viewer.
      return 'viewer'
  }
}

// ───────────────────────── Permissions ─────────────────────────

export const PERMISSIONS = [
  'payments.view',
  'payments.import',
  'payments.reconcile',
  'allocations.confirm',
  'students.view',
  'students.manage',
  'fees.view',
  'fees.manage',
  'refunds.issue',
  'receipts.generate',
  'messages.view',
  'messages.send',
  'reports.view',
  'audit.view',
  'integrations.manage',
  'users.manage',
  'organisation.manage',
  // Checkpoint 4B reconciliation permissions
  'reconciliation.view',
  'reconciliation.confirm',
  'reconciliation.reverse',
] as const
export type Permission = (typeof PERMISSIONS)[number]

// ───────────────────────── Permission Matrix ─────────────────────────
//
// ✓ = granted, blank = denied. See docs/checkpoint-2/PERMISSION_MATRIX.md
// for the authoritative matrix and rationale.

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  owner: PERMISSIONS, // owner has every permission
  admin: PERMISSIONS, // admin mirrors owner (separation exists at the audit boundary)
  finance_manager: [
    'payments.view',
    'payments.import',
    'payments.reconcile',
    'allocations.confirm',
    'students.view',
    'students.manage',
    'fees.view',
    'fees.manage',
    'refunds.issue',
    'receipts.generate',
    'messages.view',
    'messages.send',
    'reports.view',
    'audit.view',
    'reconciliation.view',
    'reconciliation.confirm',
    'reconciliation.reverse',
  ],
  operator: [
    'payments.view',
    'payments.reconcile',
    'allocations.confirm',
    'students.view',
    'fees.view',
    'receipts.generate',
    'messages.view',
    'messages.send',
    'reports.view',
    'reconciliation.view',
    'reconciliation.confirm',
  ],
  viewer: [
    'payments.view',
    'students.view',
    'fees.view',
    'messages.view',
    'reports.view',
    'reconciliation.view',
  ],
  auditor: [
    'payments.view',
    'students.view',
    'fees.view',
    'messages.view',
    'reports.view',
    'audit.view',
    'receipts.generate',
    'reconciliation.view',
  ],
}

export function rolePermissions(role: Role): readonly Permission[] {
  return ROLE_PERMISSIONS[role] ?? []
}

// ───────────────────────── Checks ─────────────────────────

export function hasPermission(ctx: { role: string }, permission: Permission): boolean {
  const role = normalizeRole(ctx.role)
  return rolePermissions(role).includes(permission)
}

export class ForbiddenError extends Error {
  status = 403
  constructor(public required: Permission, public role: string) {
    super(`forbidden: requires ${required}, you are ${role}`)
  }
  /** Legacy alias — pre-Checkpoint-2 routes read `e.your` instead of `e.role`. */
  get your(): string {
    return this.role
  }
}

/**
 * Throw `ForbiddenError` if the session lacks `permission`.
 * Use inside API route handlers — the route wrapper converts the error to
 * a 403 JSON response.
 */
export function requirePermission(ctx: { role: string }, permission: Permission): void {
  if (!hasPermission(ctx, permission)) {
    throw new ForbiddenError(permission, ctx.role)
  }
}

// ───────────────────────── Legacy role-rank (compat shim) ─────────────────────────
//
// Pre-Checkpoint-2 routes call `requireRole(ctx, 'accountant')` etc.
// We support those by treating the call as a coarse permission check:
//   'owner'           → require users.manage (only owner+admin)
//   'admin'           → require organisation.manage (only owner+admin)
//   'accountant'      → require payments.reconcile (operator+)
//   'reviewer'        → require allocations.confirm (operator+)
//   'read_only'/'viewer' → always passes (any authenticated user)
//
// Auditor (rank 0) intentionally fails accountant/reviewer checks because
// auditor cannot mutate financial state.

const ROLE_TO_PERMISSION: Record<string, Permission | null> = {
  owner: 'users.manage',
  admin: 'organisation.manage',
  accountant: 'payments.reconcile',
  finance_manager: 'payments.reconcile',
  reviewer: 'allocations.confirm',
  operator: 'allocations.confirm',
  read_only: null,
  viewer: null,
  readonly: null,
  auditor: null,
}

export function requireRole(ctx: { role: string }, min: string): void {
  const perm = ROLE_TO_PERMISSION[min]
  if (perm === null || perm === undefined) return // viewer/read_only always passes
  if (!hasPermission(ctx, perm)) {
    throw new ForbiddenError(perm, ctx.role)
  }
}

// Rank kept for callers that compare numerically — partial order.
// Auditor (0) and viewer (0) have the same rank but different permissions.
export const ROLE_RANK: Record<Role, number> = {
  viewer: 0,
  auditor: 0,
  operator: 1,
  finance_manager: 2,
  admin: 3,
  owner: 4,
}
