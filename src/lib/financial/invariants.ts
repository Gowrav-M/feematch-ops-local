/**
 * FeeMatch Ops — Financial Invariants (Checkpoint 3).
 *
 * Each function checks a single financial invariant against the database
 * (read inside the caller's transaction) and returns `null` on success or
 * a string describing the violation on failure. The service layer calls
 * these immediately BEFORE the audit-write + commit, so a violation
 * rolls back the entire transaction.
 *
 * Approved financial formula (Checkpoint 1, frozen):
 *
 *   closing = opening
 *           + charge             (FeeInstance.amount)
 *           - discount           (FeeInstance.discount)
 *           - scholarship        (FeeInstance.scholarship)
 *           - waiver             (FeeInstance.waiver)
 *           + lateFee            (FeeInstance.lateFee)
 *           - allocation         (sum of active PaymentAllocation.amount)
 *           + allocationReversal (sum of Reversal.amount where originalType='allocation')
 *           + refund             (FeeInstance.refundAmount)
 *
 * Student credit is informational — it is NOT a fee-instance payment.
 *
 * The seven invariants mandated by Checkpoint 3:
 *   I1  payment.allocationTotal <= payment.amount
 *   I2  payment.refundTotal     <= payment.amount
 *   I3  studentCredit.consumedTotal <= studentCredit.amount
 *   I4  feeInstance.paidAmount == active allocations - reversals
 *   I5  duplicate payments are excluded from unique totals
 *   I6  every successful financial command has an audit event
 *   I7  no financial mutation can commit without its audit event
 *
 * I6 and I7 are enforced structurally — `writeAudit` is the LAST write
 * inside every command's transaction, and a failed audit write rolls
 * back the whole transaction.
 */
import { Prisma } from '@prisma/client'
import { Decimal } from '@prisma/client/runtime/library'
import { toDecimal } from './types'

type Tx = Prisma.TransactionClient

/** Sum the `amount` field of a list of rows as a Decimal. */
function sum(rows: { amount: Decimal | string | number }[]): Decimal {
  return rows.reduce((acc, r) => acc.plus(toDecimal(r.amount)), new Decimal(0))
}

/**
 * I1 — Total of active allocations + reversals against a payment must not
 * exceed the payment's amount. Confirmed duplicate payments are excluded (I5).
 */
export async function invariantPaymentAllocationWithinAmount(
  tx: Tx,
  paymentId: string
): Promise<string | null> {
  const payment = await tx.payment.findUnique({
    where: { id: paymentId },
    select: { amount: true, status: true, organizationId: true },
  })
  if (!payment) return `Payment ${paymentId} not found`
  // Confirmed duplicate payments are excluded from financial totals (I5).
  if (payment.status === 'duplicate') return null

  const allocations = await tx.paymentAllocation.findMany({
    where: { paymentId, organizationId: payment.organizationId },
    select: { id: true, amount: true },
  })
  const reversals = await tx.reversal.findMany({
    where: { originalType: 'allocation', organizationId: payment.organizationId },
    select: { originalId: true, amount: true },
  })
  const reversedIds = new Set(reversals.map((r) => r.originalId))
  const activeAllocations = allocations.filter((a) => !reversedIds.has(a.id))
  const total = sum(activeAllocations)
  if (total.gt(payment.amount)) {
    return `Invariant I1 violated: allocation total ${total.toString()} exceeds payment amount ${payment.amount.toString()} for payment ${paymentId}`
  }
  return null
}

/**
 * I2 — Total of processed (non-reversed) refunds must not exceed the
 * payment's amount.
 */
export async function invariantRefundWithinAmount(
  tx: Tx,
  paymentId: string
): Promise<string | null> {
  const payment = await tx.payment.findUnique({
    where: { id: paymentId },
    select: { amount: true, organizationId: true },
  })
  if (!payment) return `Payment ${paymentId} not found`

  const refunds = await tx.refund.findMany({
    where: { paymentId, organizationId: payment.organizationId, status: 'processed' },
    select: { amount: true },
  })
  const total = sum(refunds)
  if (total.gt(payment.amount)) {
    return `Invariant I2 violated: refund total ${total.toString()} exceeds payment amount ${payment.amount.toString()} for payment ${paymentId}`
  }
  return null
}

/**
 * I3 — Consumed amount of a credit cannot exceed the credit's amount.
 * (Reversed credits are excluded — their consumedAmount is preserved for
 * audit but the credit is no longer active.)
 */
export async function invariantCreditConsumptionWithinAmount(
  tx: Tx,
  creditId: string
): Promise<string | null> {
  const credit = await tx.studentCredit.findUnique({
    where: { id: creditId },
    select: { amount: true, consumedAmount: true },
  })
  if (!credit) return `Credit ${creditId} not found`
  if (toDecimal(credit.consumedAmount).gt(credit.amount)) {
    return `Invariant I3 violated: consumed ${credit.consumedAmount.toString()} exceeds credit amount ${credit.amount.toString()} for credit ${creditId}`
  }
  return null
}

/**
 * I4 — A fee instance's `paidAmount` must equal the sum of active
 * allocations + active credit consumptions - reversals for that fee instance.
 *
 * Credit consumptions are tracked in the CreditConsumption table (each row
 * links a StudentCredit to a FeeInstance with an amount). Reversals of
 * consumptions create Reversal rows with originalType='credit_consumption'.
 */
export async function invariantFeeInstancePaidMatchesAllocations(
  tx: Tx,
  feeInstanceId: string
): Promise<string | null> {
  const fi = await tx.feeInstance.findUnique({
    where: { id: feeInstanceId },
    select: { paidAmount: true, organizationId: true },
  })
  if (!fi) return `Fee instance ${feeInstanceId} not found`

  // Active allocations = allocations with no matching Reversal(originalType='allocation').
  const allocations = await tx.paymentAllocation.findMany({
    where: { feeInstanceId, organizationId: fi.organizationId },
    select: { id: true, amount: true },
  })
  const allocationReversals = await tx.reversal.findMany({
    where: { originalType: 'allocation', organizationId: fi.organizationId },
    select: { originalId: true },
  })
  const reversedAllocationIds = new Set(allocationReversals.map((r) => r.originalId))
  const activeAllocations = allocations.filter((a) => !reversedAllocationIds.has(a.id))
  const allocationsTotal = sum(activeAllocations)

  // Active credit consumptions = consumptions with no matching Reversal(originalType='credit_consumption').
  const consumptions = await tx.creditConsumption.findMany({
    where: { feeInstanceId, organizationId: fi.organizationId },
    select: { id: true, amount: true },
  })
  const consumptionReversals = await tx.reversal.findMany({
    where: { originalType: 'credit_consumption', organizationId: fi.organizationId },
    select: { originalId: true },
  })
  const reversedConsumptionIds = new Set(consumptionReversals.map((r) => r.originalId))
  const activeConsumptions = consumptions.filter((c) => !reversedConsumptionIds.has(c.id))
  const consumptionsTotal = sum(activeConsumptions)

  const expected = allocationsTotal.plus(consumptionsTotal)
  if (!expected.equals(toDecimal(fi.paidAmount))) {
    return `Invariant I4 violated: feeInstance ${feeInstanceId} paidAmount ${fi.paidAmount.toString()} does not match active allocations ${allocationsTotal.toString()} + active consumptions ${consumptionsTotal.toString()} = ${expected.toString()}`
  }
  return null
}

/**
 * Composite invariant check — call this before committing any payment-level
 * mutation (allocation, refund, reversal, duplicate).
 */
export async function checkPaymentInvariants(
  tx: Tx,
  paymentId: string
): Promise<string | null> {
  return (
    (await invariantPaymentAllocationWithinAmount(tx, paymentId)) ??
    (await invariantRefundWithinAmount(tx, paymentId))
  )
}

/**
 * Composite invariant check — call this before committing any fee-instance
 * mutation.
 */
export async function checkFeeInstanceInvariants(
  tx: Tx,
  feeInstanceId: string
): Promise<string | null> {
  return await invariantFeeInstancePaidMatchesAllocations(tx, feeInstanceId)
}

/**
 * Composite invariant check — call this before committing any credit mutation.
 */
export async function checkCreditInvariants(
  tx: Tx,
  creditId: string
): Promise<string | null> {
  return await invariantCreditConsumptionWithinAmount(tx, creditId)
}
