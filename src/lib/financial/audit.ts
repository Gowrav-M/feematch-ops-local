/**
 * FeeMatch Ops — Financial Audit Writer (Checkpoint 3).
 *
 * Every financial command creates an immutable AuditLog row inside the
 * same `prisma.$transaction` as the mutation it documents. This module
 * exposes a single helper, `writeAudit`, that takes a Prisma transaction
 * client (`tx`) and writes the audit row.
 *
 * Invariants enforced here:
 *   - Audit rows are only written inside a transaction (caller must pass `tx`).
 *   - The `before`/`after` payloads are JSON-stringified with Decimal → string
 *     so the audit trail is exact (not a float).
 *   - The `commandType` is written into the `action` field so audit trails
 *     are queryable by command type.
 *   - The `idempotencyKey` is appended to the `after` payload for correlation.
 *
 * I7 (no mutation without audit) is enforced structurally: `writeAudit` is
 * the LAST write inside every command's transaction. A failed audit write
 * rolls back the entire transaction, including the mutation.
 */
import type { PrismaClient } from '@prisma/client'
import type { Decimal } from '@prisma/client/runtime/library'
import type { FinancialContext } from './types'

type Tx = PrismaClient | Parameters<Parameters<PrismaClient['$transaction']>[0]>[0]

export interface AuditPayload {
  commandType: string
  entityType: string
  entityId?: string
  before?: unknown
  after?: unknown
  amount?: Decimal | number | string
  idempotencyKey?: string
}

/**
 * Serialise a value for the audit log. Decimals are converted to strings
 * so the JSON representation is exact (not a float). Dates become ISO
 * strings. BigInts become strings.
 */
function toJson(value: unknown): string | null {
  if (value === null || value === undefined) return null
  return JSON.stringify(
    value,
    (_k, v) => {
      if (v instanceof Date) return v.toISOString()
      if (v && typeof v === 'object' && typeof (v as Decimal).toFixed === 'function') {
        return (v as Decimal).toString()
      }
      if (typeof v === 'bigint') return v.toString()
      return v
    },
    0
  )
}

/**
 * Write an immutable audit log row inside the caller's transaction.
 * Returns the created AuditLog row.
 *
 * CRITICAL: This must be the LAST write inside a financial command's
 * transaction, AFTER the mutation has succeeded and all invariants have
 * been verified. If the audit write fails, the whole transaction rolls
 * back — guaranteeing "no financial mutation can commit without its
 * audit event" (I7).
 */
export async function writeAudit(
  tx: Tx,
  ctx: FinancialContext,
  payload: AuditPayload
) {
  const meta = {
    command: payload.commandType,
    idempotencyKey: payload.idempotencyKey ?? null,
    amount: payload.amount !== undefined ? String(payload.amount) : null,
    correlationId: ctx.correlationId ?? null,
  }
  const afterWithMeta = payload.after
    ? { ...(payload.after as Record<string, unknown>), _meta: meta }
    : { _meta: meta }

  return tx.auditLog.create({
    data: {
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      actorName: ctx.userName,
      actorRole: ctx.userRole,
      action: payload.commandType,
      entityType: payload.entityType,
      entityId: payload.entityId ?? null,
      before: toJson(payload.before),
      after: toJson(afterWithMeta),
      ipAddress: null,
    },
  })
}
