/**
 * FeeMatch Ops — Financial Context Adapter (Checkpoint 3).
 *
 * The financial service layer expects a `FinancialContext` (from ./types).
 * The Checkpoint 2 auth layer produces an `OrganisationContext` (from
 * `@/lib/org-context`). This module bridges the two so the API routes can
 * pass their auth context straight through to the financial commands.
 */
import { db } from '@/lib/db'
import type { OrganisationContext } from '@/lib/org-context'
import type { FinancialContext } from './types'

/**
 * Convert a Checkpoint 2 `OrganisationContext` into the financial
 * service layer's `FinancialContext`. The DB handle is always the global
 * Prisma client; commands use `prisma.$transaction` for atomicity.
 */
export function toFinancialContext(ctx: OrganisationContext): FinancialContext {
  return {
    db,
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    userName: ctx.userName,
    userRole: ctx.role,
    correlationId: ctx.sessionId,
  }
}
