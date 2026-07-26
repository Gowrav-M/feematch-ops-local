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
        const payment = await tx.payment.findFirst({
          where: { id: input.paymentId, organizationId: ctx.organizationId },
          select: { id: true, status: true },
        })
        if (!payment) return notFound('NOT_FOUND_PAYMENT', `Payment ${input.paymentId} not found`)
        await tx.$executeRaw`SELECT * FROM "Payment" WHERE "id" = ${payment.id} FOR UPDATE`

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
          idempotencyKey: effectiveKey,
        })

        return ok({
          id: match.id,
          matchId: match.id,
          paymentId: payment.id,
          studentId: student.id,
          status: match.status,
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
