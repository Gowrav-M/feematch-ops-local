/**
 * FeeMatch Ops — markPaymentDuplicate / unmarkPaymentDuplicate commands
 * (Checkpoint 3, Command 10).
 *
 * Marks a payment as a confirmed duplicate of another payment. The
 * duplicate payment remains in the database (for audit) but is excluded
 * from unique financial totals and cannot be allocated.
 *
 * States modelled:
 *   - probable duplicate  → status='duplicate' with notes (set by detection)
 *   - confirmed duplicate → status='duplicate' + audit event linking to original
 *   - false positive      → status restored to 'unmatched' (unmark command)
 *   - duplicate reversal  → handled by `unmarkPaymentDuplicate`
 *
 * Rules:
 *   - both payments must exist in the active organisation
 *   - the payment being marked must NOT have any active allocations
 *     (reverse them first)
 *   - audit event required
 *   - records actor, reason
 *
 * Permission: `payments.reconcile`.
 */
import { Prisma } from '@prisma/client'
import { markPaymentDuplicateSchema, unmarkPaymentDuplicateSchema } from './validation'
import { writeAudit } from './audit'
import { withIdempotency } from './idempotency'
import type { FinancialContext, FinancialResult } from './types'
import { ok, err, toDecimal } from './types'
import { validationError, notFound, stateError } from './errors'

export interface MarkPaymentDuplicateResult {
  paymentId: string
  originalPaymentId: string
  status: string
  idempotentReplay?: boolean
}

export async function markPaymentDuplicate(
  ctx: FinancialContext,
  rawInput: unknown,
  idempotencyKey?: string,
): Promise<FinancialResult<MarkPaymentDuplicateResult>> {
  const parse = markPaymentDuplicateSchema.safeParse(rawInput)
  if (!parse.success) {
    return validationError('Invalid duplicate-mark payload', parse.error.flatten().fieldErrors as Record<string, string[]>)
  }
  const input = parse.data
  const effectiveKey = idempotencyKey ?? input.idempotencyKey

  return withIdempotency(ctx, effectiveKey, 'markPaymentDuplicate', input, async () => {
    try {
      return await ctx.db.$transaction(async (tx) => {
        const payment = await tx.payment.findFirst({
          where: { id: input.paymentId, organizationId: ctx.organizationId },
          select: { id: true, status: true, amount: true, utr: true },
        })
        if (!payment) return notFound('NOT_FOUND_PAYMENT', `Payment ${input.paymentId} not found`)

        const original = await tx.payment.findFirst({
          where: { id: input.originalPaymentId, organizationId: ctx.organizationId },
          select: { id: true, status: true, utr: true },
        })
        if (!original) return notFound('NOT_FOUND_PAYMENT', `Original payment ${input.originalPaymentId} not found`)

        if (payment.id === original.id) {
          return validationError('A payment cannot be a duplicate of itself')
        }

        // Check for active allocations.
        const activeAllocations = await tx.paymentAllocation.findMany({
          where: { paymentId: payment.id, organizationId: ctx.organizationId },
          select: { id: true },
        })
        if (activeAllocations.length > 0) {
          const reversals = await tx.reversal.findMany({
            where: { originalType: 'allocation', organizationId: ctx.organizationId },
            select: { originalId: true },
          })
          const reversedIds = new Set(reversals.map((r) => r.originalId))
          const stillActive = activeAllocations.filter((a) => !reversedIds.has(a.id))
          if (stillActive.length > 0) {
            return stateError('STATE_PAYMENT_DUPLICATE', 'Cannot mark payment as duplicate while it has active allocations. Reverse them first.')
          }
        }

        if (payment.status === 'duplicate') {
          return stateError('STATE_DUPLICATE_ALREADY_MARKED', `Payment ${payment.id} is already marked as duplicate`)
        }

        await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: 'duplicate',
            notes: `Marked as duplicate of ${original.id}. Reason: ${input.reason}`,
          },
        })

        await writeAudit(tx, ctx, {
          commandType: 'markPaymentDuplicate',
          entityType: 'payment', entityId: payment.id,
          before: { paymentStatus: payment.status, utr: payment.utr },
          after: {
            paymentId: payment.id, originalPaymentId: original.id,
            originalPaymentUtr: original.utr, reason: input.reason,
            status: 'duplicate',
          },
          amount: toDecimal(payment.amount), idempotencyKey: effectiveKey,
        })

        return ok({
          paymentId: payment.id,
          originalPaymentId: original.id,
          status: 'duplicate',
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

export async function unmarkPaymentDuplicate(
  ctx: FinancialContext,
  rawInput: unknown,
  idempotencyKey?: string,
): Promise<FinancialResult<{ paymentId: string; status: string; idempotentReplay?: boolean }>> {
  const parse = unmarkPaymentDuplicateSchema.safeParse(rawInput)
  if (!parse.success) {
    return validationError('Invalid unmark payload', parse.error.flatten().fieldErrors as Record<string, string[]>)
  }
  const input = parse.data
  const effectiveKey = idempotencyKey ?? input.idempotencyKey

  return withIdempotency(ctx, effectiveKey, 'unmarkPaymentDuplicate', input, async () => {
    try {
      return await ctx.db.$transaction(async (tx) => {
        const payment = await tx.payment.findFirst({
          where: { id: input.paymentId, organizationId: ctx.organizationId },
          select: { id: true, status: true, amount: true },
        })
        if (!payment) return notFound('NOT_FOUND_PAYMENT', `Payment ${input.paymentId} not found`)
        if (payment.status !== 'duplicate') {
          return stateError('STATE_DUPLICATE_ALREADY_MARKED', 'Payment is not marked as duplicate')
        }
        await tx.payment.update({
          where: { id: payment.id },
          data: { status: 'unmatched' },
        })
        await writeAudit(tx, ctx, {
          commandType: 'unmarkPaymentDuplicate',
          entityType: 'payment', entityId: payment.id,
          before: { paymentStatus: 'duplicate' },
          after: { paymentId: payment.id, status: 'unmatched', reason: input.reason },
          amount: toDecimal(payment.amount), idempotencyKey: effectiveKey,
        })
        return ok({ paymentId: payment.id, status: 'unmatched' })
      })
    } catch (e) {
      if (e instanceof Error && e.message.startsWith('Invariant ')) {
        return err('INVARIANT_VIOLATION', e.message)
      }
      throw e
    }
  })
}

/**
 * Transaction-aware variant of markPaymentDuplicate.
 */
export async function markPaymentDuplicateTx(
  tx: Prisma.TransactionClient,
  ctx: FinancialContext,
  input: {
    paymentId: string
    originalPaymentId: string
    reason: string
    note?: string
    idempotencyKey?: string
  },
): Promise<FinancialResult<MarkPaymentDuplicateResult>> {
  try {
    const payment = await tx.payment.findFirst({
      where: { id: input.paymentId, organizationId: ctx.organizationId },
      select: { id: true, status: true, amount: true, utr: true },
    })
    if (!payment) return notFound('NOT_FOUND_PAYMENT', `Payment ${input.paymentId} not found`)

    const original = await tx.payment.findFirst({
      where: { id: input.originalPaymentId, organizationId: ctx.organizationId },
      select: { id: true, status: true, amount: true, utr: true },
    })
    if (!original) return notFound('NOT_FOUND_PAYMENT', `Original payment ${input.originalPaymentId} not found`)

    if (payment.id === original.id) {
      return validationError('A payment cannot be a duplicate of itself')
    }

    // Check for active allocations.
    const allocations = await tx.paymentAllocation.count({
      where: { paymentId: payment.id, organizationId: ctx.organizationId },
    })
    if (allocations > 0) {
      return stateError('STATE_OVERALLOCATION', `Payment ${payment.id} has ${allocations} allocation(s) — reverse them first`)
    }

    // Mark as duplicate.
    await tx.payment.update({
      where: { id: payment.id },
      data: { status: 'duplicate', notes: input.reason },
    })

    await writeAudit(tx, ctx, {
      commandType: 'markPaymentDuplicate', entityType: 'payment', entityId: payment.id,
      before: { paymentStatus: payment.status },
      after: { paymentId: payment.id, originalPaymentId: original.id, status: 'duplicate', reason: input.reason },
      idempotencyKey: input.idempotencyKey,
    })

    return ok({
      id: payment.id,
      paymentId: payment.id,
      originalPaymentId: original.id,
      status: 'duplicate',
    })
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('Invariant ')) {
      return err('INVARIANT_VIOLATION', e.message)
    }
    throw e
  }
}
