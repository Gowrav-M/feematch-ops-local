/**
 * FeeMatch Ops — reverseRefund command (Checkpoint 3, Command 8).
 *
 * Reverses a previously-issued refund by creating a Reversal record and
 * marking the Refund as `reversed`. The original Refund row is preserved.
 *
 * Rules:
 *   - the refund must exist in the active organisation
 *   - the refund must be `processed` (not already reversed)
 *   - reason is required
 *   - prevents reversing the same refund twice
 *   - audit event required
 *
 * Permission: `refunds.issue`.
 */
import { Prisma } from '@prisma/client'
import { Decimal } from '@prisma/client/runtime/library'
import { reverseRefundSchema } from './validation'
import { writeAudit } from './audit'
import { checkPaymentInvariants } from './invariants'
import { withIdempotency } from './idempotency'
import type { FinancialContext, FinancialResult } from './types'
import { ok, err, toDecimal } from './types'
import { validationError, notFound, stateError } from './errors'

export interface ReverseRefundResult {
  id: string
  reversalId: string
  refundId: string
  paymentId: string
  amount: string
  paymentStatusAfter: string
  idempotentReplay?: boolean
}

export async function reverseRefund(
  ctx: FinancialContext,
  rawInput: unknown,
  idempotencyKey?: string,
): Promise<FinancialResult<ReverseRefundResult>> {
  const parse = reverseRefundSchema.safeParse(rawInput)
  if (!parse.success) {
    return validationError('Invalid refund reversal payload', parse.error.flatten().fieldErrors as Record<string, string[]>)
  }
  const input = parse.data
  const effectiveKey = idempotencyKey ?? input.idempotencyKey

  return withIdempotency(ctx, effectiveKey, 'reverseRefund', input, async () => {
    try {
      return await ctx.db.$transaction(async (tx) => {
        const refund = await tx.refund.findFirst({
          where: { id: input.refundId, organizationId: ctx.organizationId },
          select: { id: true, paymentId: true, amount: true, reason: true, status: true },
        })
        if (!refund) return notFound('NOT_FOUND_REFUND', `Refund ${input.refundId} not found`)

        if (refund.status === 'reversed') {
          return stateError('STATE_ALREADY_REVERSED', `Refund ${input.refundId} has already been reversed`)
        }

        // Lock the payment.
        await tx.$executeRaw`SELECT * FROM "Payment" WHERE "id" = ${refund.paymentId} FOR UPDATE`
        const payment = await tx.payment.findUnique({
          where: { id: refund.paymentId },
          select: { id: true, status: true, amount: true },
        })
        if (!payment) return notFound('NOT_FOUND_PAYMENT', 'Payment not found')

        // Create the Reversal row (compensating entry, never delete).
        const amount = toDecimal(refund.amount)
        const reversal = await tx.reversal.create({
          data: {
            organizationId: ctx.organizationId,
            originalType: 'refund',
            originalId: refund.id,
            amount: amount as unknown as Decimal,
            reason: input.reason,
            reversedBy: ctx.userId,
          },
          select: { id: true },
        })

        // Mark the refund as reversed.
        await tx.refund.update({
          where: { id: refund.id },
          data: { status: 'reversed', reversedAt: new Date() },
        })

        // Recalculate payment status.
        const remainingRefunds = await tx.refund.findMany({
          where: { paymentId: payment.id, status: 'processed' },
          select: { amount: true },
        })
        const stillRefunded = remainingRefunds.reduce(
          (acc, r) => acc.plus(toDecimal(r.amount)), new Decimal(0)
        )
        let paymentStatusAfter = payment.status
        if (stillRefunded.isZero()) {
          // No active refunds — restore based on allocations.
          const allocations = await tx.paymentAllocation.findMany({
            where: { paymentId: payment.id, organizationId: ctx.organizationId },
            select: { id: true, amount: true },
          })
          const reversals = await tx.reversal.findMany({
            where: { originalType: 'allocation', organizationId: ctx.organizationId },
            select: { originalId: true },
          })
          const reversedIds = new Set(reversals.map((r) => r.originalId))
          const active = allocations.filter((a) => !reversedIds.has(a.id))
          const totalActive = active.reduce(
            (acc, a) => acc.plus(toDecimal(a.amount)), new Decimal(0)
          )
          if (totalActive.equals(toDecimal(payment.amount))) paymentStatusAfter = 'matched'
          else if (totalActive.gt(0)) paymentStatusAfter = 'split'
          else paymentStatusAfter = 'unmatched'
        }
        await tx.payment.update({
          where: { id: payment.id }, data: { status: paymentStatusAfter },
        })

        // Invariant check.
        const inv = await checkPaymentInvariants(tx, payment.id)
        if (inv) throw new Error(inv)

        // Audit.
        await writeAudit(tx, ctx, {
          commandType: 'reverseRefund',
          entityType: 'refund', entityId: refund.id,
          before: { refundStatus: refund.status, paymentStatus: payment.status },
          after: {
            reversalId: reversal.id, refundId: refund.id, paymentId: payment.id,
            amount: amount.toString(), reason: input.reason,
            refundStatusAfter: 'reversed', paymentStatusAfter,
          },
          amount, idempotencyKey: effectiveKey,
        })

        return ok({
          id: reversal.id,
          reversalId: reversal.id,
          refundId: refund.id,
          paymentId: payment.id,
          amount: amount.toString(),
          paymentStatusAfter,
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
