/**
 * FeeMatch Ops — consumeStudentCredit command (Checkpoint 3, Command 5).
 *
 * Applies part (or all) of a StudentCredit to a fee instance. Atomic with
 * row-level locking on the credit so two concurrent consumptions cannot
 * double-spend the same credit.
 *
 * Unlike a naive "bump consumedAmount" approach, this command creates a
 * CreditConsumption row for each consumption — a fully auditable record
 * linking the credit to the fee instance. The fee instance's paidAmount
 * is updated to reflect the credit application.
 *
 * Rules:
 *   - amount > 0
 *   - credit belongs to the active organisation
 *   - student + fee instance belong to the same organisation
 *   - credit must be `active` (not consumed or reversed)
 *   - amount cannot exceed the credit's available balance
 *   - fee instance must be open (not paid/waived/refunded)
 *   - amount cannot exceed the open fee-instance balance
 *   - audit event required
 *   - link the consumption to both the credit and the fee instance
 */
import { Prisma } from '@prisma/client'
import { Decimal } from '@prisma/client/runtime/library'
import { consumeStudentCreditSchema } from './validation'
import { writeAudit } from './audit'
import { checkCreditInvariants, checkFeeInstanceInvariants } from './invariants'
import { withIdempotency } from './idempotency'
import { getCreditAvailableBalance, getFeeInstanceOpenBalance, getFeeInstanceCharge } from './balances'
import type { FinancialContext, FinancialResult } from './types'
import { ok, err, toDecimal } from './types'
import { validationError, notFound, stateError } from './errors'

export interface ConsumeStudentCreditResult {
  id: string
  consumptionId: string
  creditId: string
  feeInstanceId: string
  studentId: string
  amount: string
  creditRemaining: string
  feeInstanceRemaining: string
  creditStatusAfter: string
  feeInstanceStatusAfter: string
  idempotentReplay?: boolean
}

export async function consumeStudentCredit(
  ctx: FinancialContext,
  rawInput: unknown,
  idempotencyKey?: string,
): Promise<FinancialResult<ConsumeStudentCreditResult>> {
  const parse = consumeStudentCreditSchema.safeParse(rawInput)
  if (!parse.success) {
    return validationError('Invalid consume payload', parse.error.flatten().fieldErrors as Record<string, string[]>)
  }
  const input = parse.data
  const effectiveKey = idempotencyKey ?? input.idempotencyKey

  return withIdempotency(ctx, effectiveKey, 'consumeStudentCredit', input, async () => {
    try {
      return await ctx.db.$transaction(async (tx) => {
        // Fetch the credit to verify it exists + belongs to this org.
        const creditInitial = await tx.studentCredit.findFirst({
          where: { id: input.creditId, organizationId: ctx.organizationId },
          select: {
            id: true, studentId: true, paymentId: true, amount: true,
            consumedAmount: true, status: true, source: true,
          },
        })
        if (!creditInitial) return notFound('NOT_FOUND_CREDIT', `Credit ${input.creditId} not found`)
        if (creditInitial.studentId !== input.studentId) {
          return validationError('Credit does not belong to the specified student')
        }
        // Lock the credit row — blocks concurrent transactions until the
        // first commits. After acquiring the lock we RE-FETCH the row
        // so we see the latest committed consumedAmount.
        await tx.$executeRaw`SELECT * FROM "StudentCredit" WHERE "id" = ${creditInitial.id} FOR UPDATE`
        const credit = await tx.studentCredit.findUnique({
          where: { id: creditInitial.id },
          select: {
            id: true, studentId: true, paymentId: true, amount: true,
            consumedAmount: true, status: true, source: true,
          },
        })
        if (!credit) return notFound('NOT_FOUND_CREDIT', `Credit ${input.creditId} not found`)

        if (credit.status === 'consumed') {
          return stateError('STATE_CREDIT_CONSUMED', 'Credit has already been fully consumed')
        }
        if (credit.status === 'reversed') {
          return stateError('STATE_CREDIT_REVERSED', 'Credit has been reversed')
        }

        // Verify the student.
        const student = await tx.student.findFirst({
          where: { id: input.studentId, organizationId: ctx.organizationId },
          select: { id: true, name: true },
        })
        if (!student) return notFound('NOT_FOUND_STUDENT', `Student ${input.studentId} not found`)

        // Fetch + lock the fee instance.
        const fi = await tx.feeInstance.findFirst({
          where: { id: input.feeInstanceId, organizationId: ctx.organizationId, studentId: input.studentId },
          select: {
            id: true, amount: true, paidAmount: true, discount: true,
            scholarship: true, waiver: true, status: true,
          },
        })
        if (!fi) return notFound('NOT_FOUND_FEE_INSTANCE', `Fee instance ${input.feeInstanceId} not found for this student`)
        await tx.$executeRaw`SELECT * FROM "FeeInstance" WHERE "id" = ${fi.id} FOR UPDATE`

        if (fi.status === 'paid' || fi.status === 'waived' || fi.status === 'refunded') {
          return stateError('STATE_FEE_SETTLED', `Fee instance is ${fi.status}; cannot receive credit consumption`)
        }

        // Compute balances.
        const amount = toDecimal(input.amount)
        const creditAvailable = getCreditAvailableBalance(credit)
        if (amount.gt(creditAvailable)) {
          return stateError('STATE_INSUFFICIENT_BALANCE', `Consumption ${amount.toString()} exceeds available credit balance ${creditAvailable.toString()}`)
        }
        const fiOpen = getFeeInstanceOpenBalance(fi)
        if (amount.gt(fiOpen)) {
          return stateError('STATE_OVERALLOCATION', `Consumption ${amount.toString()} exceeds open fee-instance balance ${fiOpen.toString()}`)
        }

        // Create the CreditConsumption row — the auditable record.
        const consumption = await tx.creditConsumption.create({
          data: {
            organizationId: ctx.organizationId,
            creditId: credit.id,
            studentId: student.id,
            feeInstanceId: fi.id,
            amount: amount as unknown as Decimal,
            note: input.note ?? null,
            consumedBy: ctx.userId,
          },
          select: { id: true },
        })

        // Update the credit's consumedAmount + status.
        const newConsumed = toDecimal(credit.consumedAmount).plus(amount)
        const newCreditStatus = newConsumed.equals(toDecimal(credit.amount)) ? 'consumed' : 'active'
        await tx.studentCredit.update({
          where: { id: credit.id },
          data: {
            consumedAmount: newConsumed as unknown as Decimal,
            status: newCreditStatus,
          },
        })

        // Update the fee instance paidAmount + status.
        const newPaid = toDecimal(fi.paidAmount).plus(amount)
        const fiCharge = getFeeInstanceCharge(fi)
        const newFiStatus = newPaid.gte(fiCharge) ? 'paid' : 'partial'
        await tx.feeInstance.update({
          where: { id: fi.id },
          data: { paidAmount: newPaid as unknown as Decimal, status: newFiStatus },
        })

        // Invariant checks.
        const creditInv = await checkCreditInvariants(tx, credit.id)
        if (creditInv) throw new Error(creditInv)
        const fiInv = await checkFeeInstanceInvariants(tx, fi.id)
        if (fiInv) throw new Error(fiInv)

        // Audit.
        await writeAudit(tx, ctx, {
          commandType: 'consumeStudentCredit',
          entityType: 'student_credit', entityId: credit.id,
          before: {
            creditConsumedAmount: toDecimal(credit.consumedAmount).toString(),
            creditStatus: credit.status,
            feeInstancePaidAmount: toDecimal(fi.paidAmount).toString(),
            feeInstanceStatus: fi.status,
          },
          after: {
            consumptionId: consumption.id, creditId: credit.id, feeInstanceId: fi.id,
            studentId: student.id, amount: amount.toString(),
            creditConsumedAmountAfter: newConsumed.toString(),
            creditStatusAfter: newCreditStatus,
            feeInstancePaidAmountAfter: newPaid.toString(),
            feeInstanceStatusAfter: newFiStatus,
          },
          amount, idempotencyKey: effectiveKey,
        })

        return ok({
          id: consumption.id,
          consumptionId: consumption.id,
          creditId: credit.id,
          feeInstanceId: fi.id,
          studentId: student.id,
          amount: amount.toString(),
          creditRemaining: toDecimal(credit.amount).minus(newConsumed).toString(),
          feeInstanceRemaining: fiOpen.minus(amount).toString(),
          creditStatusAfter: newCreditStatus,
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

/**
 * Transaction-aware variant of consumeStudentCredit.
 */
export async function consumeStudentCreditTx(
  tx: Prisma.TransactionClient,
  ctx: FinancialContext,
  input: {
    creditId: string
    studentId: string
    feeInstanceId: string
    amount: number | Decimal
    note?: string
    idempotencyKey?: string
  },
): Promise<FinancialResult<ConsumeStudentCreditResult>> {
  try {
    // Lock the credit row.
    await tx.$executeRaw`SELECT * FROM "StudentCredit" WHERE "id" = ${input.creditId} FOR UPDATE`

    const credit = await tx.studentCredit.findFirst({
      where: { id: input.creditId, organizationId: ctx.organizationId },
      select: { id: true, studentId: true, paymentId: true, amount: true, consumedAmount: true, status: true, source: true },
    })
    if (!credit) return notFound('NOT_FOUND_CREDIT', `Credit ${input.creditId} not found`)
    if (credit.studentId !== input.studentId) {
      return validationError('Credit does not belong to the specified student')
    }
    if (credit.status !== 'active') {
      return stateError('STATE_CREDIT_INACTIVE', `Credit is ${credit.status}, not active`)
    }

    // Lock the credit again for the balance check.
    await tx.$executeRaw`SELECT * FROM "StudentCredit" WHERE "id" = ${credit.id} FOR UPDATE`
    const available = getCreditAvailableBalance(credit)
    const amount = toDecimal(input.amount)
    if (amount.gt(available)) {
      return stateError('STATE_INSUFFICIENT_CREDIT', `Consumption amount ${amount.toString()} exceeds available credit balance ${available.toString()}`)
    }

    // Verify fee instance.
    const fi = await tx.feeInstance.findFirst({
      where: { id: input.feeInstanceId, organizationId: ctx.organizationId, studentId: input.studentId },
      select: { id: true, amount: true, paidAmount: true, discount: true, scholarship: true, waiver: true, status: true },
    })
    if (!fi) return notFound('NOT_FOUND_FEE_INSTANCE', `Fee instance ${input.feeInstanceId} not found for this student`)
    if (fi.status === 'paid' || fi.status === 'waived' || fi.status === 'refunded') {
      return stateError('STATE_FEE_SETTLED', `Fee instance is ${fi.status}; cannot consume credit against it`)
    }

    const fiOpen = getFeeInstanceOpenBalance(fi)
    if (amount.gt(fiOpen)) {
      return stateError('STATE_OVERALLOCATION', `Consumption amount ${amount.toString()} exceeds open fee-instance balance ${fiOpen.toString()}`)
    }

    // Create consumption record.
    const consumption = await tx.creditConsumption.create({
      data: { organizationId: ctx.organizationId, studentId: input.studentId, creditId: credit.id, feeInstanceId: fi.id, amount: amount as unknown as Decimal },
      select: { id: true },
    })

    // Update credit consumedAmount.
    const newConsumed = toDecimal(credit.consumedAmount).plus(amount)
    const newCreditStatus = newConsumed.gte(toDecimal(credit.amount)) ? 'consumed' : 'active'
    await tx.studentCredit.update({ where: { id: credit.id }, data: { consumedAmount: newConsumed as unknown as Decimal, status: newCreditStatus } })

    // Update fee instance.
    const newPaid = toDecimal(fi.paidAmount).plus(amount)
    const fiCharge = getFeeInstanceCharge(fi)
    const newFiStatus = newPaid.gte(fiCharge) ? 'paid' : 'partial'
    await tx.feeInstance.update({ where: { id: fi.id }, data: { paidAmount: newPaid as unknown as Decimal, status: newFiStatus } })

    // Invariants.
    const creditInv = await checkCreditInvariants(tx, credit.id)
    if (creditInv) throw new Error(creditInv)
    const fiInv = await checkFeeInstanceInvariants(tx, fi.id)
    if (fiInv) throw new Error(fiInv)

    await writeAudit(tx, ctx, {
      commandType: 'consumeStudentCredit', entityType: 'student', entityId: input.studentId,
      before: { creditAmount: toDecimal(credit.amount).toString(), creditConsumed: toDecimal(credit.consumedAmount).toString(), feeInstancePaid: toDecimal(fi.paidAmount).toString() },
      after: { consumptionId: consumption.id, creditId: credit.id, feeInstanceId: fi.id, amount: amount.toString(), creditConsumedAfter: newConsumed.toString(), feeInstanceStatusAfter: newFiStatus },
      amount, idempotencyKey: input.idempotencyKey,
    })

    return ok({
      id: consumption.id, consumptionId: consumption.id, creditId: credit.id,
      feeInstanceId: fi.id, studentId: input.studentId,
      amount: amount.toString(),
      creditRemaining: newConsumed.toString(),
      feeInstanceRemaining: newPaid.toString(),
      creditStatusAfter: newCreditStatus,
      feeInstanceStatusAfter: newFiStatus,
    })
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('Invariant ')) {
      return err('INVARIANT_VIOLATION', e.message)
    }
    throw e
  }
}
