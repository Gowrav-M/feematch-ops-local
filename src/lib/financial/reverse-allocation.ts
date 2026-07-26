/**
 * FeeMatch Ops — reverseAllocation command (Checkpoint 3, Command 7).
 *
 * Creates a compensating Reversal record that nullifies an allocation. The
 * original PaymentAllocation row is preserved (we never delete financial
 * history). The reversal:
 *   - decreases the fee instance paidAmount
 *   - re-opens the fee instance status if it was 'paid'
 *   - recalculates the payment status (split if partial, unmatched if 0)
 *   - links the Reversal row to the original allocation via (originalType, originalId)
 *   - prevents reversing the same allocation twice
 *
 * Permission: `payments.reconcile`.
 */
import { Prisma } from '@prisma/client'
import { Decimal } from '@prisma/client/runtime/library'
import { reverseAllocationSchema } from './validation'
import { writeAudit } from './audit'
import { checkPaymentInvariants, checkFeeInstanceInvariants } from './invariants'
import { withIdempotency } from './idempotency'
import { getFeeInstanceCharge } from './balances'
import type { FinancialContext, FinancialResult } from './types'
import { ok, err, toDecimal } from './types'
import { validationError, notFound, stateError } from './errors'

export interface ReverseAllocationResult {
  id: string
  reversalId: string
  allocationId: string
  paymentId: string
  feeInstanceId: string
  amount: string
  paymentStatusAfter: string
  feeInstanceStatusAfter: string
  idempotentReplay?: boolean
}

export async function reverseAllocation(
  ctx: FinancialContext,
  rawInput: unknown,
  idempotencyKey?: string,
): Promise<FinancialResult<ReverseAllocationResult>> {
  const parse = reverseAllocationSchema.safeParse(rawInput)
  if (!parse.success) {
    return validationError('Invalid reversal payload', parse.error.flatten().fieldErrors as Record<string, string[]>)
  }
  const input = parse.data
  const effectiveKey = idempotencyKey ?? input.idempotencyKey

  return withIdempotency(ctx, effectiveKey, 'reverseAllocation', input, async () => {
    try {
      return await ctx.db.$transaction(async (tx) => {
        // Fetch the allocation.
        const allocation = await tx.paymentAllocation.findFirst({
          where: { id: input.allocationId, organizationId: ctx.organizationId },
          select: { id: true, paymentId: true, feeInstanceId: true, amount: true },
        })
        if (!allocation) return notFound('NOT_FOUND_ALLOCATION', `Allocation ${input.allocationId} not found`)

        // Check if already reversed.
        const existingReversal = await tx.reversal.findFirst({
          where: { originalType: 'allocation', originalId: allocation.id, organizationId: ctx.organizationId },
          select: { id: true },
        })
        if (existingReversal) {
          return stateError('STATE_ALREADY_REVERSED', `Allocation ${input.allocationId} has already been reversed`)
        }

        // Lock the payment + fee instance.
        await tx.$executeRaw`SELECT * FROM "Payment" WHERE "id" = ${allocation.paymentId} FOR UPDATE`
        await tx.$executeRaw`SELECT * FROM "FeeInstance" WHERE "id" = ${allocation.feeInstanceId} FOR UPDATE`

        const payment = await tx.payment.findUnique({
          where: { id: allocation.paymentId },
          select: { id: true, amount: true, status: true },
        })
        if (!payment) return notFound('NOT_FOUND_PAYMENT', 'Payment not found')

        const fi = await tx.feeInstance.findUnique({
          where: { id: allocation.feeInstanceId },
          select: {
            id: true, amount: true, paidAmount: true, discount: true,
            scholarship: true, waiver: true, status: true,
          },
        })
        if (!fi) return notFound('NOT_FOUND_FEE_INSTANCE', 'Fee instance not found')

        // Create the Reversal record (compensating entry, never delete).
        const amount = toDecimal(allocation.amount)
        const reversal = await tx.reversal.create({
          data: {
            organizationId: ctx.organizationId,
            originalType: 'allocation',
            originalId: allocation.id,
            amount: amount as unknown as Decimal,
            reason: input.reason,
            reversedBy: ctx.userId,
          },
          select: { id: true },
        })

        // Reverse the fee instance paidAmount.
        const newPaid = toDecimal(fi.paidAmount).minus(amount)
        const fiCharge = getFeeInstanceCharge(fi)
        const newFiStatus = newPaid.lte(0) ? 'due' : (newPaid.gte(fiCharge) ? 'paid' : 'partial')
        await tx.feeInstance.update({
          where: { id: fi.id },
          data: {
            paidAmount: newPaid.lt(0) ? (new Decimal(0) as unknown as Decimal) : (newPaid as unknown as Decimal),
            status: newFiStatus,
          },
        })

        // Recalculate the payment status based on active allocations.
        const activeAllocations = await tx.paymentAllocation.findMany({
          where: { paymentId: payment.id, organizationId: ctx.organizationId },
          select: { id: true, amount: true },
        })
        const allReversals = await tx.reversal.findMany({
          where: { originalType: 'allocation', organizationId: ctx.organizationId },
          select: { originalId: true },
        })
        const reversedIds = new Set(allReversals.map((r) => r.originalId))
        const stillActive = activeAllocations.filter((a) => !reversedIds.has(a.id))
        const stillActiveTotal = stillActive.reduce(
          (acc, a) => acc.plus(toDecimal(a.amount)), new Decimal(0)
        )
        let paymentStatusAfter = 'unmatched'
        if (stillActiveTotal.equals(toDecimal(payment.amount))) paymentStatusAfter = 'matched'
        else if (stillActiveTotal.gt(0)) paymentStatusAfter = 'split'
        await tx.payment.update({
          where: { id: payment.id }, data: { status: paymentStatusAfter },
        })

        // Invariant checks.
        const paymentInv = await checkPaymentInvariants(tx, payment.id)
        if (paymentInv) throw new Error(paymentInv)
        const fiInv = await checkFeeInstanceInvariants(tx, fi.id)
        if (fiInv) throw new Error(fiInv)

        // Audit.
        await writeAudit(tx, ctx, {
          commandType: 'reverseAllocation',
          entityType: 'payment_allocation', entityId: allocation.id,
          before: {
            paymentStatus: payment.status, feeInstanceStatus: fi.status,
            feeInstancePaidAmount: toDecimal(fi.paidAmount).toString(),
          },
          after: {
            reversalId: reversal.id, allocationId: allocation.id,
            paymentId: payment.id, feeInstanceId: fi.id,
            amount: amount.toString(), reason: input.reason,
            paymentStatusAfter, feeInstanceStatusAfter: newFiStatus,
            feeInstancePaidAmountAfter: newPaid.lt(0) ? '0' : newPaid.toString(),
          },
          amount, idempotencyKey: effectiveKey,
        })

        return ok({
          id: reversal.id,
          reversalId: reversal.id,
          allocationId: allocation.id,
          paymentId: payment.id,
          feeInstanceId: fi.id,
          amount: amount.toString(),
          paymentStatusAfter,
          feeInstanceStatusAfter: newFiStatus,
        })
      })
    } catch (e) {
      if (e instanceof Error && e.message.startsWith('Invariant ')) {
        return err('INVARIANT_VIOLATION', e.message)
      }
      throw e
    }
  })
}
