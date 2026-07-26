/**
 * FeeMatch Ops — Financial Balance Helpers (Checkpoint 3).
 *
 * Shared read helpers that compute exact Decimal balances inside a
 * caller's transaction. All money arithmetic uses Prisma `Decimal` —
 * we never convert to JavaScript floating-point for calculation.
 *
 * IMPORTANT: callers MUST hold a `SELECT ... FOR UPDATE` lock on the
 * relevant Payment / FeeInstance / StudentCredit row before calling
 * these helpers, so the balance reflects the latest committed state.
 */
import { Prisma } from '@prisma/client'
import { Decimal } from '@prisma/client/runtime/library'
import { toDecimal } from './types'

type Tx = Prisma.TransactionClient

/**
 * Compute the available (unallocated, non-refunded) balance on a payment.
 *   available = payment.amount - active_allocations - processed_refunds
 *
 * "Active" allocations = allocations with no matching Reversal row.
 */
export async function getPaymentAvailableBalance(
  tx: Tx,
  paymentId: string,
  organizationId: string,
  paymentAmount: Decimal,
): Promise<{ available: Decimal; allocated: Decimal; refunded: Decimal }> {
  const [allocations, refunds, reversals] = await Promise.all([
    tx.paymentAllocation.findMany({
      where: { paymentId, organizationId },
      select: { id: true, amount: true },
    }),
    tx.refund.findMany({
      where: { paymentId, organizationId, status: 'processed' },
      select: { amount: true },
    }),
    tx.reversal.findMany({
      where: { originalType: 'allocation', organizationId },
      select: { originalId: true, amount: true },
    }),
  ])
  const reversedIds = new Set(reversals.map((r) => r.originalId))
  const active = allocations.filter((a) => !reversedIds.has(a.id))
  const allocated = active.reduce((acc, a) => acc.plus(toDecimal(a.amount)), new Decimal(0))
  const refunded = refunds.reduce((acc, r) => acc.plus(toDecimal(r.amount)), new Decimal(0))
  return {
    available: paymentAmount.minus(allocated).minus(refunded),
    allocated,
    refunded,
  }
}

/**
 * Compute the refundable balance on a payment.
 *   refundable = min(payment.amount - processed_refunds, available_balance)
 *
 * We cap at the available balance so we never refund money that's
 * currently allocated to a fee instance. Reverse the allocation first
 * if a refund needs to exceed the available balance.
 */
export async function getPaymentRefundableBalance(
  tx: Tx,
  paymentId: string,
  organizationId: string,
  paymentAmount: Decimal,
): Promise<{ refundable: Decimal; allocated: Decimal; refunded: Decimal }> {
  const { available, allocated, refunded } = await getPaymentAvailableBalance(
    tx, paymentId, organizationId, paymentAmount
  )
  const cap = paymentAmount.minus(refunded)
  return {
    refundable: cap.lt(available) ? cap : available,
    allocated,
    refunded,
  }
}

/**
 * Compute the open balance on a fee instance.
 *   open = charge - discount - scholarship - waiver - paidAmount
 *
 * Caller MUST hold a FOR UPDATE lock on the FeeInstance row.
 */
export function getFeeInstanceOpenBalance(fi: {
  amount: Decimal | string | number
  discount: Decimal | string | number
  scholarship: Decimal | string | number
  waiver: Decimal | string | number
  paidAmount: Decimal | string | number
}): Decimal {
  return toDecimal(fi.amount)
    .minus(toDecimal(fi.discount))
    .minus(toDecimal(fi.scholarship))
    .minus(toDecimal(fi.waiver))
    .minus(toDecimal(fi.paidAmount))
}

/**
 * Compute the charge (post-discount, post-scholarship, post-waiver) of a fee instance.
 *   charge = amount - discount - scholarship - waiver
 */
export function getFeeInstanceCharge(fi: {
  amount: Decimal | string | number
  discount: Decimal | string | number
  scholarship: Decimal | string | number
  waiver: Decimal | string | number
}): Decimal {
  return toDecimal(fi.amount)
    .minus(toDecimal(fi.discount))
    .minus(toDecimal(fi.scholarship))
    .minus(toDecimal(fi.waiver))
}

/**
 * Compute the available (unconsumed) balance on a student credit.
 *   available = credit.amount - credit.consumedAmount
 *
 * Caller MUST hold a FOR UPDATE lock on the StudentCredit row.
 */
export function getCreditAvailableBalance(credit: {
  amount: Decimal | string | number
  consumedAmount: Decimal | string | number
}): Decimal {
  return toDecimal(credit.amount).minus(toDecimal(credit.consumedAmount))
}
