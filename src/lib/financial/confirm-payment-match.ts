/**
 * FeeMatch Ops — confirmPaymentMatch command (Checkpoint 3, Command 11).
 *
 * Confirms a payment→student match without allocating. This is the
 * record-level "we know who paid" confirmation; allocations are a
 * separate command (`allocatePayment` / `splitPayment`).
 *
 * Rules:
 *   - payment and student must exist in the active organisation
 *   - payment must NOT be a duplicate or refunded
 *   - if a previous pending match exists, it is rejected
 *   - audit event required
 *
 * Permission: `payments.reconcile`.
 *
 * ATOMICITY (Checkpoint 4B hardening):
 *   The internal `confirmPaymentMatchTx` function accepts an existing Prisma
 *   transaction client (`tx`). This allows callers (like `confirmCandidate`)
 *   to include the match creation in their OWN transaction without nesting.
 *   The public `confirmPaymentMatch` function wraps `confirmPaymentMatchTx`
 *   in its own `$transaction` for standalone use.
 */
import { Prisma } from '@prisma/client'
import { confirmPaymentMatchSchema } from './validation'
import { writeAudit } from './audit'
import { withIdempotency } from './idempotency'
import type { FinancialContext, FinancialResult } from './types'
import { ok, err } from './types'
import { validationError, notFound, stateError } from './errors'

export interface ConfirmPaymentMatchResult {
  id: string
  matchId: string
  paymentId: string
  studentId: string
  status: string
  idempotentReplay?: boolean
}

/**
 * Transaction-aware internal match confirmation.
 *
 * Accepts an existing Prisma transaction client (`tx`). All writes happen
 * inside the caller's transaction — no nested `$transaction` call.
 *
 * The caller is responsible for:
 *   - locking the Payment row with `SELECT ... FOR UPDATE` BEFORE calling this
 *   - committing or rolling back the transaction
 *
 * This function does:
 *   1. verify the payment is eligible (not duplicate/refunded)
 *   2. verify the student exists in the org
 *   3. reject any existing confirmed match for a different student
 *   4. create the PaymentMatch row
 *   5. update match suggestions
 *   6. write the audit event
 *
 * If ANY step fails, the caller's transaction rolls back — no partial state.
 */
export async function confirmPaymentMatchTx(
  tx: Prisma.TransactionClient,
  ctx: FinancialContext,
  input: {
    paymentId: string
    studentId: string
    note?: string
    idempotencyKey?: string
  },
): Promise<FinancialResult<ConfirmPaymentMatchResult>> {
  const payment = await tx.payment.findFirst({
    where: { id: input.paymentId, organizationId: ctx.organizationId },
    select: { id: true, status: true },
  })
  if (!payment) return notFound('NOT_FOUND_PAYMENT', `Payment ${input.paymentId} not found`)

  if (payment.status === 'duplicate') {
    return stateError('STATE_PAYMENT_DUPLICATE', 'Cannot match a payment marked as duplicate')
  }
  if (payment.status === 'refund') {
    return stateError('STATE_PAYMENT_REFUNDED', 'Cannot match a refunded payment')
  }

  const student = await tx.student.findFirst({
    where: { id: input.studentId, organizationId: ctx.organizationId },
    select: { id: true, name: true },
  })
  if (!student) return notFound('NOT_FOUND_STUDENT', `Student ${input.studentId} not found`)

  // Check for an existing confirmed match.
  const existing = await tx.paymentMatch.findFirst({
    where: { paymentId: payment.id, organizationId: ctx.organizationId, status: 'confirmed' },
    select: { id: true, studentId: true },
  })
  if (existing) {
    if (existing.studentId === student.id) {
      return stateError('STATE_MATCH_ALREADY_CONFIRMED', 'This payment is already matched to this student')
    }
    // Reassigning a match — mark the old one as rejected.
    await tx.paymentMatch.update({
      where: { id: existing.id },
      data: { status: 'rejected' },
    })
  }

  const match = await tx.paymentMatch.create({
    data: {
      organizationId: ctx.organizationId,
      paymentId: payment.id,
      studentId: student.id,
      confirmedBy: ctx.userId,
      confirmedRole: ctx.userRole,
      confirmedAt: new Date(),
      status: 'confirmed',
      note: input.note ?? null,
    },
    select: { id: true, status: true },
  })

  await tx.matchSuggestion.updateMany({
    where: { paymentId: payment.id, studentId: student.id, organizationId: ctx.organizationId },
    data: { status: 'confirmed' },
  })
  await tx.matchSuggestion.updateMany({
    where: { paymentId: payment.id, organizationId: ctx.organizationId, status: 'pending' },
    data: { status: 'rejected' },
  })

  await writeAudit(tx, ctx, {
    commandType: 'confirmPaymentMatch',
    entityType: 'payment_match', entityId: match.id,
    before: { paymentStatus: payment.status },
    after: {
      matchId: match.id, paymentId: payment.id, studentId: student.id,
      studentName: student.name, status: match.status, note: input.note ?? null,
    },
    idempotencyKey: input.idempotencyKey,
  })

  return ok({
    id: match.id,
    matchId: match.id,
    paymentId: payment.id,
    studentId: student.id,
    status: match.status,
  })
}

/**
 * Public confirmPaymentMatch command.
 *
 * Wraps `confirmPaymentMatchTx` in its own `$transaction` for standalone use
 * (e.g. when called directly from an API route without a surrounding
 * reconciliation transaction).
 */
export async function confirmPaymentMatch(
  ctx: FinancialContext,
  rawInput: unknown,
  idempotencyKey?: string,
): Promise<FinancialResult<ConfirmPaymentMatchResult>> {
  const parse = confirmPaymentMatchSchema.safeParse(rawInput)
  if (!parse.success) {
    return validationError('Invalid match payload', parse.error.flatten().fieldErrors as Record<string, string[]>)
  }
  const input = parse.data
  const effectiveKey = idempotencyKey ?? input.idempotencyKey

  return withIdempotency(ctx, effectiveKey, 'confirmPaymentMatch', input, async () => {
    try {
      return await ctx.db.$transaction(async (tx) => {
        // Lock the payment row before calling the tx-aware function
        await tx.$executeRaw`SELECT * FROM "Payment" WHERE "id" = ${input.paymentId} FOR UPDATE`
        return confirmPaymentMatchTx(tx, ctx, {
          paymentId: input.paymentId,
          studentId: input.studentId,
          note: input.note,
          idempotencyKey: effectiveKey,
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
