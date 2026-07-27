/**
 * FeeMatch Ops — allocatePayment command (Checkpoint 3, Command 2).
 *
 * Allocates an amount from a payment to a fee instance. Atomic, with
 * row-level locking on the payment and fee instance so two concurrent
 * allocations against the same ₹6,000 payment cannot allocate more than
 * ₹6,000 in total.
 *
 * Rules:
 *   - amount > 0
 *   - payment belongs to the active organisation
 *   - student and fee instance belong to the same organisation
 *   - payment must NOT be `duplicate`, `refund`, or reversed
 *   - allocation cannot exceed available payment balance
 *   - allocation cannot exceed the open fee-instance balance
 *   - partial allocation is allowed
 *   - settled fee instances cannot receive extra allocation
 *   - every allocation creates an audit event in the same transaction
 *   - remaining payment value stays explicitly unallocated (no implicit credit)
 */
import { Prisma } from '@prisma/client'
import { Decimal } from '@prisma/client/runtime/library'
import { allocatePaymentSchema } from './validation'
import { writeAudit } from './audit'
import { checkPaymentInvariants, checkFeeInstanceInvariants } from './invariants'
import { withIdempotency } from './idempotency'
import { getPaymentAvailableBalance, getFeeInstanceOpenBalance, getFeeInstanceCharge } from './balances'
import type { FinancialContext, FinancialResult } from './types'
import { ok, err, toDecimal } from './types'
import { validationError, notFound, stateError, conflictError } from './errors'

export interface AllocatePaymentResult {
  id: string
  allocationId: string
  paymentId: string
  feeInstanceId: string
  studentId: string
  amount: string
  paymentStatusAfter: string
  feeInstanceStatusAfter: string
  paymentRemaining: string
  feeInstanceRemaining: string
  idempotentReplay?: boolean
}

export async function allocatePayment(
  ctx: FinancialContext,
  rawInput: unknown,
  idempotencyKey?: string,
): Promise<FinancialResult<AllocatePaymentResult>> {
  const parse = allocatePaymentSchema.safeParse(rawInput)
  if (!parse.success) {
    return validationError('Invalid allocation payload', parse.error.flatten().fieldErrors as Record<string, string[]>)
  }
  const input = parse.data
  const effectiveKey = idempotencyKey ?? input.idempotencyKey

  return withIdempotency(ctx, effectiveKey, 'allocatePayment', input, async () => {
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
          return stateError('STATE_PAYMENT_DUPLICATE', 'Cannot allocate a payment marked as duplicate')
        }
        if (payment.status === 'refund') {
          return stateError('STATE_PAYMENT_REFUNDED', 'Cannot allocate a payment that has been refunded')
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
          return stateError('STATE_FEE_SETTLED', `Fee instance is ${fi.status}; cannot receive further allocation`)
        }

        // Compute balances.
        const amount = toDecimal(input.amount)
        const { available: paymentAvailable } = await getPaymentAvailableBalance(
          tx, payment.id, ctx.organizationId, toDecimal(payment.amount)
        )
        if (amount.gt(paymentAvailable)) {
          return stateError('STATE_OVERALLOCATION', `Allocation amount ${amount.toString()} exceeds available payment balance ${paymentAvailable.toString()}`)
        }
        const fiOpen = getFeeInstanceOpenBalance(fi)
        if (amount.gt(fiOpen)) {
          return stateError('STATE_OVERALLOCATION', `Allocation amount ${amount.toString()} exceeds open fee-instance balance ${fiOpen.toString()}`)
        }

        // Create the allocation row.
        const allocation = await tx.paymentAllocation.create({
          data: {
            organizationId: ctx.organizationId,
            paymentId: payment.id,
            feeInstanceId: fi.id,
            amount: amount as unknown as Decimal,
          },
          select: { id: true },
        })

        // Update the fee instance paidAmount + status.
        const newPaid = toDecimal(fi.paidAmount).plus(amount)
        const fiCharge = getFeeInstanceCharge(fi)
        const newFiStatus = newPaid.gte(fiCharge) ? 'paid' : 'partial'
        await tx.feeInstance.update({
          where: { id: fi.id },
          data: { paidAmount: newPaid as unknown as Decimal, status: newFiStatus },
        })

        // Update the payment status.
        const totalAllocatedAfter = toDecimal(payment.amount).minus(paymentAvailable).plus(amount)
        const paymentStatusAfter = totalAllocatedAfter.equals(toDecimal(payment.amount)) ? 'matched' : 'split'
        await tx.payment.update({
          where: { id: payment.id },
          data: { status: paymentStatusAfter },
        })

        // Invariant checks.
        const paymentInv = await checkPaymentInvariants(tx, payment.id)
        if (paymentInv) throw new Error(paymentInv)
        const fiInv = await checkFeeInstanceInvariants(tx, fi.id)
        if (fiInv) throw new Error(fiInv)

        // Audit (last write — I7).
        await writeAudit(tx, ctx, {
          commandType: 'allocatePayment',
          entityType: 'payment',
          entityId: payment.id,
          before: {
            paymentStatus: payment.status,
            feeInstanceStatus: fi.status,
            feeInstancePaidAmount: toDecimal(fi.paidAmount).toString(),
          },
          after: {
            allocationId: allocation.id, paymentId: payment.id, feeInstanceId: fi.id,
            studentId: student.id, studentName: student.name,
            amount: amount.toString(),
            paymentStatusAfter, feeInstanceStatusAfter: newFiStatus,
            feeInstancePaidAmountAfter: newPaid.toString(),
          },
          amount,
          idempotencyKey: effectiveKey,
        })

        return ok({
          id: allocation.id,
          allocationId: allocation.id,
          paymentId: payment.id,
          feeInstanceId: fi.id,
          studentId: student.id,
          amount: amount.toString(),
          paymentStatusAfter,
          feeInstanceStatusAfter: newFiStatus,
          paymentRemaining: toDecimal(payment.amount).minus(totalAllocatedAfter).toString(),
          feeInstanceRemaining: fiOpen.minus(amount).toString(),
        })
      })
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        return conflictError('CONFLICT_DUPLICATE_FEE_INSTANCE', 'Allocation already exists')
      }
      if (e instanceof Error && e.message.startsWith('Invariant ')) {
        return err('INVARIANT_VIOLATION', e.message)
      }
      throw e
    }
  })
}

/**
 * Transaction-aware variant of allocatePayment.
 * Accepts an existing Prisma transaction client.
 * Does NOT create its own transaction or idempotency wrapper.
 * The caller is responsible for transaction and idempotency.
 */
export async function allocatePaymentTx(
  tx: Prisma.TransactionClient,
  ctx: FinancialContext,
  input: {
    paymentId: string
    studentId: string
    feeInstanceId: string
    amount: number | Decimal
    note?: string
    idempotencyKey?: string
  },
): Promise<FinancialResult<AllocatePaymentResult>> {
  try {
    // Fetch + lock the payment.
    const payment = await tx.payment.findFirst({
      where: { id: input.paymentId, organizationId: ctx.organizationId },
      select: { id: true, amount: true, status: true },
    })
    if (!payment) return notFound('NOT_FOUND_PAYMENT', `Payment ${input.paymentId} not found`)
    await tx.$executeRaw`SELECT * FROM "Payment" WHERE "id" = ${payment.id} FOR UPDATE`

    if (payment.status === 'duplicate') {
      return stateError('STATE_PAYMENT_DUPLICATE', 'Cannot allocate a payment marked as duplicate')
    }
    if (payment.status === 'refund') {
      return stateError('STATE_PAYMENT_REFUNDED', 'Cannot allocate a payment that has been refunded')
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
      select: { id: true, amount: true, paidAmount: true, discount: true, scholarship: true, waiver: true, status: true },
    })
    if (!fi) return notFound('NOT_FOUND_FEE_INSTANCE', `Fee instance ${input.feeInstanceId} not found for this student`)
    await tx.$executeRaw`SELECT * FROM "FeeInstance" WHERE "id" = ${fi.id} FOR UPDATE`

    if (fi.status === 'paid' || fi.status === 'waived' || fi.status === 'refunded') {
      return stateError('STATE_FEE_SETTLED', `Fee instance is ${fi.status}; cannot receive further allocation`)
    }

    // Compute balances.
    const amount = toDecimal(input.amount)
    const { available: paymentAvailable } = await getPaymentAvailableBalance(tx, payment.id, ctx.organizationId, toDecimal(payment.amount))
    if (amount.gt(paymentAvailable)) {
      return stateError('STATE_OVERALLOCATION', `Allocation amount ${amount.toString()} exceeds available payment balance ${paymentAvailable.toString()}`)
    }
    const fiOpen = getFeeInstanceOpenBalance(fi)
    if (amount.gt(fiOpen)) {
      return stateError('STATE_OVERALLOCATION', `Allocation amount ${amount.toString()} exceeds open fee-instance balance ${fiOpen.toString()}`)
    }

    // Create the allocation row.
    const allocation = await tx.paymentAllocation.create({
      data: { organizationId: ctx.organizationId, paymentId: payment.id, feeInstanceId: fi.id, amount: amount as unknown as Decimal },
      select: { id: true },
    })

    // Update fee instance.
    const newPaid = toDecimal(fi.paidAmount).plus(amount)
    const fiCharge = getFeeInstanceCharge(fi)
    const newFiStatus = newPaid.gte(fiCharge) ? 'paid' : 'partial'
    await tx.feeInstance.update({ where: { id: fi.id }, data: { paidAmount: newPaid as unknown as Decimal, status: newFiStatus } })

    // Update payment status.
    const totalAllocatedAfter = toDecimal(payment.amount).minus(paymentAvailable).plus(amount)
    const paymentStatusAfter = totalAllocatedAfter.equals(toDecimal(payment.amount)) ? 'matched' : 'split'
    await tx.payment.update({ where: { id: payment.id }, data: { status: paymentStatusAfter } })

    // Invariants.
    const paymentInv = await checkPaymentInvariants(tx, payment.id)
    if (paymentInv) throw new Error(paymentInv)
    const fiInv = await checkFeeInstanceInvariants(tx, fi.id)
    if (fiInv) throw new Error(fiInv)

    // Audit.
    await writeAudit(tx, ctx, {
      commandType: 'allocatePayment', entityType: 'payment', entityId: payment.id,
      before: { paymentStatus: payment.status, feeInstanceStatus: fi.status, feeInstancePaidAmount: toDecimal(fi.paidAmount).toString() },
      after: { allocationId: allocation.id, paymentId: payment.id, feeInstanceId: fi.id, studentId: student.id, studentName: student.name, amount: amount.toString(), paymentStatusAfter, feeInstanceStatusAfter: newFiStatus, feeInstancePaidAmountAfter: newPaid.toString() },
      amount, idempotencyKey: input.idempotencyKey,
    })

    return ok({
      id: allocation.id, allocationId: allocation.id, paymentId: payment.id, feeInstanceId: fi.id, studentId: student.id,
      amount: amount.toString(), paymentStatusAfter, feeInstanceStatusAfter: newFiStatus,
      paymentRemaining: toDecimal(payment.amount).minus(totalAllocatedAfter).toString(),
      feeInstanceRemaining: fiOpen.minus(amount).toString(),
    })
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      return conflictError('CONFLICT_DUPLICATE_FEE_INSTANCE', 'Allocation already exists')
    }
    if (e instanceof Error && e.message.startsWith('Invariant ')) {
      return err('INVARIANT_VIOLATION', e.message)
    }
    throw e
  }
}
