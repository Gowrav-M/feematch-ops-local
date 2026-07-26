/**
 * FeeMatch Ops — reverseCredit command (Checkpoint 3, Command 9).
 *
 * Reverses a StudentCredit by creating a Reversal record and marking the
 * credit as `reversed`. The credit's `consumedAmount` is preserved so we
 * can audit how much was consumed before the reversal. Only the unconsumed
 * portion is reversed.
 *
 * Rules:
 *   - the credit must exist in the active organisation
 *   - the credit must be `active` (not already reversed)
 *   - if the credit has been partially consumed, only the unconsumed portion
 *     is reversed
 *   - reason is required
 *   - audit event required
 *
 * Permission: `payments.reconcile`.
 */
import { Prisma } from '@prisma/client'
import { Decimal } from '@prisma/client/runtime/library'
import { reverseCreditSchema } from './validation'
import { writeAudit } from './audit'
import { withIdempotency } from './idempotency'
import { getCreditAvailableBalance } from './balances'
import type { FinancialContext, FinancialResult } from './types'
import { ok, err, toDecimal } from './types'
import { validationError, notFound, stateError } from './errors'

export interface ReverseCreditResult {
  id: string
  reversalId: string
  creditId: string
  amount: string
  status: string
  idempotentReplay?: boolean
}

export async function reverseCredit(
  ctx: FinancialContext,
  rawInput: unknown,
  idempotencyKey?: string,
): Promise<FinancialResult<ReverseCreditResult>> {
  const parse = reverseCreditSchema.safeParse(rawInput)
  if (!parse.success) {
    return validationError('Invalid credit reversal payload', parse.error.flatten().fieldErrors as Record<string, string[]>)
  }
  const input = parse.data
  const effectiveKey = idempotencyKey ?? input.idempotencyKey

  return withIdempotency(ctx, effectiveKey, 'reverseCredit', input, async () => {
    try {
      return await ctx.db.$transaction(async (tx) => {
        const credit = await tx.studentCredit.findFirst({
          where: { id: input.creditId, organizationId: ctx.organizationId },
          select: { id: true, studentId: true, amount: true, consumedAmount: true, status: true },
        })
        if (!credit) return notFound('NOT_FOUND_CREDIT', `Credit ${input.creditId} not found`)
        await tx.$executeRaw`SELECT * FROM "StudentCredit" WHERE "id" = ${credit.id} FOR UPDATE`

        if (credit.status === 'reversed') {
          return stateError('STATE_CREDIT_REVERSED', `Credit ${credit.id} is already reversed`)
        }
        const available = getCreditAvailableBalance(credit)
        if (available.lte(0)) {
          return stateError('STATE_CREDIT_CONSUMED', 'Credit has been fully consumed; nothing to reverse')
        }

        const reversal = await tx.reversal.create({
          data: {
            organizationId: ctx.organizationId,
            originalType: 'credit',
            originalId: credit.id,
            amount: available as unknown as Decimal,
            reason: input.reason,
            reversedBy: ctx.userId,
          },
          select: { id: true },
        })

        await tx.studentCredit.update({
          where: { id: credit.id },
          data: { status: 'reversed' },
        })

        await writeAudit(tx, ctx, {
          commandType: 'reverseCredit',
          entityType: 'student_credit', entityId: credit.id,
          before: {
            creditStatus: credit.status,
            creditAmount: toDecimal(credit.amount).toString(),
            creditConsumed: toDecimal(credit.consumedAmount).toString(),
          },
          after: {
            reversalId: reversal.id, creditId: credit.id,
            reversedAmount: available.toString(), reason: input.reason,
            creditStatusAfter: 'reversed',
          },
          amount: available, idempotencyKey: effectiveKey,
        })

        return ok({
          id: reversal.id,
          reversalId: reversal.id,
          creditId: credit.id,
          amount: available.toString(),
          status: 'reversed',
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
