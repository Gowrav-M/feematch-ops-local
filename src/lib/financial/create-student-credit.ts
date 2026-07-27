/**
 * FeeMatch Ops — createStudentCredit command (Checkpoint 3, Command 4).
 *
 * Creates an auditable StudentCredit record. Credits are NOT implicit —
 * they must be explicitly created from a payment surplus, manual adjustment,
 * or a reversal. The credit's `amount` is fixed at creation; consumption
 * is tracked in `consumedAmount` via the consumeStudentCredit command
 * (which creates CreditConsumption rows for full auditability).
 *
 * Permission: `payments.reconcile`.
 */
import { Prisma } from '@prisma/client'
import { Decimal } from '@prisma/client/runtime/library'
import { createStudentCreditSchema } from './validation'
import { writeAudit } from './audit'
import { checkCreditInvariants } from './invariants'
import { withIdempotency } from './idempotency'
import type { FinancialContext, FinancialResult } from './types'
import { ok, err, toDecimal } from './types'
import { validationError, notFound } from './errors'

export interface CreateStudentCreditResult {
  id: string
  creditId: string
  studentId: string
  paymentId: string | null
  amount: string
  source: string
  status: string
  idempotentReplay?: boolean
}

export async function createStudentCredit(
  ctx: FinancialContext,
  rawInput: unknown,
  idempotencyKey?: string,
): Promise<FinancialResult<CreateStudentCreditResult>> {
  const parse = createStudentCreditSchema.safeParse(rawInput)
  if (!parse.success) {
    return validationError('Invalid credit payload', parse.error.flatten().fieldErrors as Record<string, string[]>)
  }
  const input = parse.data
  const effectiveKey = idempotencyKey ?? input.idempotencyKey

  return withIdempotency(ctx, effectiveKey, 'createStudentCredit', input, async () => {
    try {
      return await ctx.db.$transaction(async (tx) => {
        const student = await tx.student.findFirst({
          where: { id: input.studentId, organizationId: ctx.organizationId },
          select: { id: true, name: true },
        })
        if (!student) return notFound('NOT_FOUND_STUDENT', `Student ${input.studentId} not found`)

        let payment: { id: string; status: string } | null = null
        if (input.paymentId) {
          payment = await tx.payment.findFirst({
            where: { id: input.paymentId, organizationId: ctx.organizationId },
            select: { id: true, status: true },
          })
          if (!payment) return notFound('NOT_FOUND_PAYMENT', `Payment ${input.paymentId} not found`)
        }

        const amount = toDecimal(input.amount)
        const credit = await tx.studentCredit.create({
          data: {
            organizationId: ctx.organizationId,
            studentId: student.id,
            paymentId: payment?.id ?? null,
            amount: amount as unknown as Decimal,
            consumedAmount: new Decimal(0) as unknown as Decimal,
            status: 'active',
            source: input.source,
            note: input.note ?? null,
          },
          select: { id: true, studentId: true, paymentId: true, amount: true, source: true, status: true },
        })

        const inv = await checkCreditInvariants(tx, credit.id)
        if (inv) throw new Error(inv)

        await writeAudit(tx, ctx, {
          commandType: 'createStudentCredit',
          entityType: 'student_credit', entityId: credit.id,
          before: null,
          after: {
            creditId: credit.id, studentId: student.id, studentName: student.name,
            paymentId: credit.paymentId, amount: credit.amount.toString(),
            source: credit.source, status: credit.status,
          },
          amount: credit.amount, idempotencyKey: effectiveKey,
        })

        return ok({
          id: credit.id,
          creditId: credit.id,
          studentId: credit.studentId,
          paymentId: credit.paymentId,
          amount: credit.amount.toString(),
          source: credit.source,
          status: credit.status,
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

/**
 * Transaction-aware variant of createStudentCredit.
 */
export async function createStudentCreditTx(
  tx: Prisma.TransactionClient,
  ctx: FinancialContext,
  input: {
    studentId: string
    paymentId?: string
    amount: number | Decimal
    source: string
    note?: string
    idempotencyKey?: string
  },
): Promise<FinancialResult<CreateStudentCreditResult>> {
  try {
    const student = await tx.student.findFirst({
      where: { id: input.studentId, organizationId: ctx.organizationId },
      select: { id: true, name: true },
    })
    if (!student) return notFound('NOT_FOUND_STUDENT', `Student ${input.studentId} not found`)

    if (input.paymentId) {
      const payment = await tx.payment.findFirst({
        where: { id: input.paymentId, organizationId: ctx.organizationId },
        select: { id: true },
      })
      if (!payment) return notFound('NOT_FOUND_PAYMENT', `Payment ${input.paymentId} not found`)
    }

    const amount = toDecimal(input.amount)
    const credit = await tx.studentCredit.create({
      data: {
        organizationId: ctx.organizationId,
        studentId: student.id,
        paymentId: input.paymentId ?? null,
        amount: amount as unknown as Decimal,
        source: input.source,
        status: 'active',
      },
      select: { id: true, amount: true, source: true, status: true },
    })

    const creditInv = await checkCreditInvariants(tx, credit.id)
    if (creditInv) throw new Error(creditInv)

    await writeAudit(tx, ctx, {
      commandType: 'createStudentCredit', entityType: 'student', entityId: student.id,
      before: null,
      after: { creditId: credit.id, studentId: student.id, studentName: student.name, amount: amount.toString(), source: input.source, status: credit.status },
      amount, idempotencyKey: input.idempotencyKey,
    })

    return ok({
      id: credit.id, creditId: credit.id, studentId: student.id,
      paymentId: input.paymentId ?? null, amount: amount.toString(),
      source: input.source, status: credit.status,
    })
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('Invariant ')) {
      return err('INVARIANT_VIOLATION', e.message)
    }
    throw e
  }
}
