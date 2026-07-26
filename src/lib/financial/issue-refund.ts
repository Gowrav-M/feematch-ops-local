/**
 * FeeMatch Ops — issueRefund command (Checkpoint 3, Command 6).
 *
 * Records a refund against a payment. Refunds are compensating records —
 * the original payment and its allocations are preserved.
 *
 * Rules:
 *   - amount > 0
 *   - amount cannot exceed the payment's refundable balance
 *     (refundable = min(amount - already-refunded, available balance))
 *   - reason is required
 *   - refund is recorded transactionally
 *   - audit event is required
 *
 * Permission: `refunds.issue`.
 *
 * Concurrency: Two concurrent refunds against the same payment are
 * serialised by the FOR UPDATE lock on the Payment row, so the second
 * refund sees the updated refund total and is rejected if it would
 * exceed the refundable balance.
 */
import { Prisma } from '@prisma/client'
import { Decimal } from '@prisma/client/runtime/library'
import { issueRefundSchema } from './validation'
import { writeAudit } from './audit'
import { checkPaymentInvariants } from './invariants'
import { withIdempotency } from './idempotency'
import { getPaymentRefundableBalance } from './balances'
import type { FinancialContext, FinancialResult } from './types'
import { ok, err, toDecimal } from './types'
import { validationError, notFound, stateError } from './errors'

export interface IssueRefundResult {
  id: string
  refundId: string
  paymentId: string
  amount: string
  reason: string
  status: string
  refundableRemaining: string
  idempotentReplay?: boolean
}

export async function issueRefund(
  ctx: FinancialContext,
  rawInput: unknown,
  idempotencyKey?: string,
): Promise<FinancialResult<IssueRefundResult>> {
  const parse = issueRefundSchema.safeParse(rawInput)
  if (!parse.success) {
    return validationError('Invalid refund payload', parse.error.flatten().fieldErrors as Record<string, string[]>)
  }
  const input = parse.data
  const effectiveKey = idempotencyKey ?? input.idempotencyKey

  return withIdempotency(ctx, effectiveKey, 'issueRefund', input, async () => {
    try {
      return await ctx.db.$transaction(async (tx) => {
        // Fetch + lock the payment.
        const payment = await tx.payment.findFirst({
          where: { id: input.paymentId, organizationId: ctx.organizationId },
          select: { id: true, amount: true, status: true },
        })
        if (!payment) return notFound('NOT_FOUND_PAYMENT', `Payment ${input.paymentId} not found`)
        await tx.$executeRaw`SELECT * FROM "Payment" WHERE "id" = ${payment.id} FOR UPDATE`

        if (payment.status === 'duplicate') {
          return stateError('STATE_PAYMENT_DUPLICATE', 'Cannot refund a payment marked as duplicate')
        }

        // Compute refundable balance.
        const amount = toDecimal(input.amount)
        const { refundable } = await getPaymentRefundableBalance(
          tx, payment.id, ctx.organizationId, toDecimal(payment.amount)
        )
        if (amount.gt(refundable)) {
          return stateError('STATE_REFUND_EXCEEDED', `Refund amount ${amount.toString()} exceeds refundable balance ${refundable.toString()}. Reverse allocations first.`)
        }

        // Create the Refund row.
        const refund = await tx.refund.create({
          data: {
            organizationId: ctx.organizationId,
            paymentId: payment.id,
            amount: amount as unknown as Decimal,
            reason: input.reason,
            status: 'processed',
            processedBy: ctx.userId,
            processedAt: new Date(),
          },
          select: { id: true, amount: true, reason: true, status: true },
        })

        // Update the payment status to 'refund' if fully refunded.
        const allRefunds = await tx.refund.findMany({
          where: { paymentId: payment.id, status: 'processed' },
          select: { amount: true },
        })
        const totalRefunded = allRefunds.reduce(
          (acc, r) => acc.plus(toDecimal(r.amount)), new Decimal(0)
        )
        const newPaymentStatus = totalRefunded.equals(toDecimal(payment.amount)) ? 'refund' : payment.status
        await tx.payment.update({
          where: { id: payment.id }, data: { status: newPaymentStatus },
        })

        // Invariant check.
        const inv = await checkPaymentInvariants(tx, payment.id)
        if (inv) throw new Error(inv)

        // Audit.
        await writeAudit(tx, ctx, {
          commandType: 'issueRefund',
          entityType: 'refund', entityId: refund.id,
          before: { paymentStatus: payment.status },
          after: {
            refundId: refund.id, paymentId: payment.id,
            amount: refund.amount.toString(), reason: refund.reason,
            status: refund.status, paymentStatusAfter: newPaymentStatus,
            totalRefunded: totalRefunded.toString(),
          },
          amount: refund.amount, idempotencyKey: effectiveKey,
        })

        return ok({
          id: refund.id,
          refundId: refund.id,
          paymentId: payment.id,
          amount: refund.amount.toString(),
          reason: refund.reason,
          status: refund.status,
          refundableRemaining: refundable.minus(amount).toString(),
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
