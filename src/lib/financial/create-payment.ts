/**
 * FeeMatch Ops — createPayment command (Checkpoint 3, Command 1).
 *
 * Creates a new Payment record. Idempotent via the (organizationId, utr)
 * unique index when a UTR is supplied, and via the IdempotencyKey table
 * when an idempotency key is supplied. Produces an AuditLog row in the
 * same transaction.
 *
 * Permission required: `payments.import` (enforced by the API route).
 */
import { Prisma } from '@prisma/client'
import { Decimal } from '@prisma/client/runtime/library'
import { createPaymentSchema } from './validation'
import { writeAudit } from './audit'
import { withIdempotency } from './idempotency'
import type { FinancialContext, FinancialResult } from './types'
import { ok, toDecimal } from './types'
import { validationError, notFound, conflictError } from './errors'

export interface CreatePaymentResult {
  id: string
  amount: string
  type: string
  status: string
  utr: string | null
  receivedAt: string
  idempotentReplay?: boolean
}

export async function createPayment(
  ctx: FinancialContext,
  rawInput: unknown,
  idempotencyKey?: string,
): Promise<FinancialResult<CreatePaymentResult>> {
  const parse = createPaymentSchema.safeParse(rawInput)
  if (!parse.success) {
    return validationError('Invalid payment payload', parse.error.flatten().fieldErrors as Record<string, string[]>)
  }
  const input = parse.data
  const effectiveKey = idempotencyKey ?? input.idempotencyKey

  return withIdempotency(ctx, effectiveKey, 'createPayment', input, async () => {
    try {
      return await ctx.db.$transaction(async (tx) => {
        // Verify the payment source (if supplied) belongs to this org.
        if (input.sourceId) {
          const source = await tx.paymentSource.findFirst({
            where: { id: input.sourceId, organizationId: ctx.organizationId },
            select: { id: true },
          })
          if (!source) return notFound('NOT_FOUND_ORGANISATION', 'Payment source not found in this organisation')
        }

        // Check for duplicate UTR within the org (defence-in-depth:
        // the unique index also catches this, but we want a friendly code).
        if (input.utr) {
          const existing = await tx.payment.findFirst({
            where: { organizationId: ctx.organizationId, utr: input.utr },
            select: { id: true },
          })
          if (existing) {
            return conflictError('CONFLICT_DUPLICATE_REFERENCE', `A payment with UTR ${input.utr} already exists (id=${existing.id})`)
          }
        }

        const amount = toDecimal(input.amount)
        const paidAt = input.paidAt ? new Date(input.paidAt) : new Date()
        const payment = await tx.payment.create({
          data: {
            organizationId: ctx.organizationId,
            sourceId: input.sourceId ?? null,
            type: input.type,
            amount: amount as unknown as Decimal,
            currency: 'INR',
            payerName: input.payerName ?? null,
            payerPhone: input.payerPhone ?? null,
            utr: input.utr ?? null,
            reference: input.reference ?? null,
            paidAt,
            receivedAt: new Date(),
            status: 'unmatched',
            notes: input.note ?? null,
          },
          select: { id: true, amount: true, type: true, status: true, utr: true, receivedAt: true },
        })

        await writeAudit(tx, ctx, {
          commandType: 'createPayment',
          entityType: 'payment',
          entityId: payment.id,
          before: null,
          after: {
            id: payment.id, type: payment.type, amount: payment.amount.toString(),
            utr: payment.utr, sourceId: input.sourceId ?? null,
          },
          amount: payment.amount,
          idempotencyKey: effectiveKey,
        })

        return ok({
          id: payment.id,
          amount: payment.amount.toString(),
          type: payment.type,
          status: payment.status,
          utr: payment.utr,
          receivedAt: payment.receivedAt.toISOString(),
        })
      })
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        return conflictError('CONFLICT_DUPLICATE_REFERENCE', 'A payment with this UTR already exists')
      }
      throw e
    }
  })
}
