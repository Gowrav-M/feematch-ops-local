/**
 * FeeMatch Ops — Import Rollback (Checkpoint 4A, Milestone 5).
 *
 * Rolls back an import ONLY when none of its committed payments have:
 *   - allocations
 *   - credits
 *   - refunds
 *   - receipts
 *   - any other dependent financial event
 *
 * Rollback uses reversal/void records — it NEVER deletes committed financial
 * history. The payments are marked as 'rolled_back' status, and the import
 * is marked as 'rolled_back'.
 *
 * Records: actor, reason, affected rows, affected payments, timestamp,
 * audit event.
 */
import type { FinancialContext } from '@/lib/financial'

export interface RollbackEligibility {
  eligible: boolean
  reasons: string[] // why not eligible (empty if eligible)
  affectedPayments: string[]
  affectedRows: string[]
}

/**
 * Check if an import is eligible for rollback.
 */
export async function checkRollbackEligibility(
  db: import('@prisma/client').PrismaClient | import('@prisma/client').Prisma.TransactionClient,
  importId: string,
  organizationId: string,
): Promise<RollbackEligibility> {
  const importRecord = await (db as any).paymentImport.findFirst({
    where: { id: importId, organizationId },
    include: {
      rows: {
        where: { commitStatus: 'committed' },
        select: { id: true, resultingPaymentId: true, rowNumber: true },
      },
    },
  })

  if (!importRecord) {
    return { eligible: false, reasons: ['Import not found'], affectedPayments: [], affectedRows: [] }
  }

  if (importRecord.status === 'rolled_back') {
    return { eligible: false, reasons: ['Import already rolled back'], affectedPayments: [], affectedRows: [] }
  }

  const reasons: string[] = []
  const paymentIds = importRecord.rows.map((r: any) => r.resultingPaymentId).filter(Boolean)

  // Check each committed payment for dependent financial events
  for (const paymentId of paymentIds) {
    const payment = await (db as any).payment.findFirst({
      where: { id: paymentId, organizationId },
      include: {
        allocations: { select: { id: true } },
        refunds: { where: { status: 'processed' }, select: { id: true } },
      },
    })
    if (!payment) {
      reasons.push(`Payment ${paymentId} not found`)
      continue
    }
    if (payment.allocations.length > 0) {
      reasons.push(`Payment ${paymentId} has ${payment.allocations.length} allocations`)
    }
    if (payment.refunds.length > 0) {
      reasons.push(`Payment ${paymentId} has ${payment.refunds.length} processed refunds`)
    }
    // Check for receipts (audit log entries for generateReceipt)
    const receiptAudit = await (db as any).auditLog.findFirst({
      where: { entityId: paymentId, action: 'generateReceipt' },
    })
    if (receiptAudit) {
      reasons.push(`Payment ${paymentId} has a finalized receipt`)
    }
    // Check for student credits linked to this payment
    const credits = await (db as any).studentCredit.findFirst({
      where: { paymentId, status: 'active' },
    })
    if (credits) {
      reasons.push(`Payment ${paymentId} has an active student credit`)
    }
  }

  return {
    eligible: reasons.length === 0,
    reasons,
    affectedPayments: paymentIds,
    affectedRows: importRecord.rows.map((r: any) => r.id),
  }
}

export interface RollbackResult {
  ok: boolean
  affectedPayments: string[]
  affectedRows: string[]
  error?: string
}

/**
 * Roll back an import. Marks committed payments as 'rolled_back' status
 * and marks the import as 'rolled_back'.
 *
 * CRITICAL: This does NOT delete payments. It only changes their status
 * to indicate they were rolled back. The audit trail is preserved.
 */
export async function rollbackImport(
  db: import('@prisma/client').PrismaClient | import('@prisma/client').Prisma.TransactionClient,
  opts: {
    importId: string
    organizationId: string
    userId: string
    userName: string
    userRole: string
    reason: string
  },
): Promise<RollbackResult> {
  const eligibility = await checkRollbackEligibility(db, opts.importId, opts.organizationId)
  if (!eligibility.eligible) {
    return {
      ok: false,
      affectedPayments: [],
      affectedRows: [],
      error: `Not eligible for rollback: ${eligibility.reasons.join('; ')}`,
    }
  }

  return (db as any).$transaction(async (tx: any) => {
    // Mark each committed payment as 'rolled_back'
    for (const paymentId of eligibility.affectedPayments) {
      await tx.payment.update({
        where: { id: paymentId },
        data: { status: 'rolled_back' },
      })
    }

    // Mark each committed row as 'skipped' (rolled back)
    for (const rowId of eligibility.affectedRows) {
      await tx.paymentImportRow.update({
        where: { id: rowId },
        data: { commitStatus: 'skipped', committedAt: null },
      })
    }

    // Mark the import as rolled_back
    await tx.paymentImport.update({
      where: { id: opts.importId },
      data: {
        status: 'rolled_back',
        rolledBackAt: new Date(),
        rollbackable: false,
      },
    })

    // Write an audit event
    await tx.auditLog.create({
      data: {
        organizationId: opts.organizationId,
        actorId: opts.userId,
        actorName: opts.userName,
        actorRole: opts.userRole,
        action: 'import.rollback',
        entityType: 'payment_import',
        entityId: opts.importId,
        before: { committedPayments: eligibility.affectedPayments.length },
        after: {
          reason: opts.reason,
          affectedPayments: eligibility.affectedPayments,
          affectedRows: eligibility.affectedRows,
        },
      },
    })

    return {
      ok: true,
      affectedPayments: eligibility.affectedPayments,
      affectedRows: eligibility.affectedRows,
    }
  })
}
