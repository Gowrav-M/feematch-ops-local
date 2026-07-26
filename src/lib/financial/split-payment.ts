/**
 * FeeMatch Ops — splitPayment command (Checkpoint 3, Command 3).
 *
 * Allocates one payment across multiple fee instances in a single atomic
 * transaction. If ANY allocation is invalid, the entire split rolls back.
 *
 * Rules:
 *   - validate the total BEFORE writing anything
 *   - all allocations execute in ONE transaction
 *   - rollback ALL allocations if any one is invalid
 *   - preserve any remaining unallocated payment value
 *   - prevent duplicate fee-instance entries in the request
 *   - each allocation gets its own audit event in the same transaction
 */
import { Prisma } from '@prisma/client'
import { Decimal } from '@prisma/client/runtime/library'
import { splitPaymentSchema } from './validation'
import { writeAudit } from './audit'
import { checkPaymentInvariants, checkFeeInstanceInvariants } from './invariants'
import { withIdempotency } from './idempotency'
import { getPaymentAvailableBalance, getFeeInstanceOpenBalance, getFeeInstanceCharge } from './balances'
import type { FinancialContext, FinancialResult } from './types'
import { ok, err, toDecimal } from './types'
import { validationError, notFound, stateError, conflictError } from './errors'

export interface SplitPaymentResult {
  paymentId: string
  studentId: string
  allocations: Array<{
    allocationId: string
    feeInstanceId: string
    amount: string
    feeInstanceStatusAfter: string
  }>
  totalAllocated: string
  paymentStatusAfter: string
  paymentRemaining: string
  idempotentReplay?: boolean
}

export async function splitPayment(
  ctx: FinancialContext,
  rawInput: unknown,
  idempotencyKey?: string,
): Promise<FinancialResult<SplitPaymentResult>> {
  const parse = splitPaymentSchema.safeParse(rawInput)
  if (!parse.success) {
    return validationError('Invalid split payload', parse.error.flatten().fieldErrors as Record<string, string[]>)
  }
  const input = parse.data
  const effectiveKey = idempotencyKey ?? input.idempotencyKey

  // Reject duplicate fee-instance entries.
  const feeInstanceIds = input.allocations.map((a) => a.feeInstanceId)
  if (new Set(feeInstanceIds).size !== feeInstanceIds.length) {
    return conflictError('CONFLICT_DUPLICATE_FEE_INSTANCE', 'Duplicate fee-instance entries are not allowed in a split request')
  }

  return withIdempotency(ctx, effectiveKey, 'splitPayment', input, async () => {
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
          return stateError('STATE_PAYMENT_DUPLICATE', 'Cannot split a payment marked as duplicate')
        }
        if (payment.status === 'refund') {
          return stateError('STATE_PAYMENT_REFUNDED', 'Cannot split a payment that has been refunded')
        }

        // Verify the student.
        const student = await tx.student.findFirst({
          where: { id: input.studentId, organizationId: ctx.organizationId },
          select: { id: true, name: true },
        })
        if (!student) return notFound('NOT_FOUND_STUDENT', `Student ${input.studentId} not found`)

        // Pre-compute the total requested amount and validate against the
        // available payment balance BEFORE writing any rows.
        const totalRequested = input.allocations.reduce(
          (acc, a) => acc.plus(toDecimal(a.amount)), new Decimal(0)
        )
        if (!totalRequested.gt(0)) {
          return validationError('Total allocation amount must be greater than zero')
        }
        const { available: paymentAvailable } = await getPaymentAvailableBalance(
          tx, payment.id, ctx.organizationId, toDecimal(payment.amount)
        )
        if (totalRequested.gt(paymentAvailable)) {
          return stateError('STATE_OVERALLOCATION', `Total split amount ${totalRequested.toString()} exceeds available payment balance ${paymentAvailable.toString()}`)
        }

        // Fetch + lock all fee instances. Validate each one.
        type FiRow = {
          id: string; amount: Prisma.Decimal; paidAmount: Prisma.Decimal;
          discount: Prisma.Decimal; scholarship: Prisma.Decimal; waiver: Prisma.Decimal;
          status: string;
        }
        const feeInstances: { fi: FiRow; requested: Decimal }[] = []
        for (const a of input.allocations) {
          const fi = await tx.feeInstance.findFirst({
            where: { id: a.feeInstanceId, organizationId: ctx.organizationId, studentId: input.studentId },
            select: {
              id: true, amount: true, paidAmount: true, discount: true,
              scholarship: true, waiver: true, status: true,
            },
          })
          if (!fi) return notFound('NOT_FOUND_FEE_INSTANCE', `Fee instance ${a.feeInstanceId} not found for this student`)
          await tx.$executeRaw`SELECT * FROM "FeeInstance" WHERE "id" = ${fi.id} FOR UPDATE`
          if (fi.status === 'paid' || fi.status === 'waived' || fi.status === 'refunded') {
            return stateError('STATE_FEE_SETTLED', `Fee instance ${fi.id} is ${fi.status}; cannot receive further allocation`)
          }
          const open = getFeeInstanceOpenBalance(fi)
          const amt = toDecimal(a.amount)
          if (amt.gt(open)) {
            return stateError('STATE_OVERALLOCATION', `Allocation of ${amt.toString()} for fee instance ${fi.id} exceeds open balance ${open.toString()}`)
          }
          feeInstances.push({ fi: fi as FiRow, requested: amt })
        }

        // All validation passed — write allocations.
        const allocationResults: SplitPaymentResult['allocations'] = []
        let cumulativeAllocated = new Decimal(0)
        for (const { fi, requested } of feeInstances) {
          const allocation = await tx.paymentAllocation.create({
            data: {
              organizationId: ctx.organizationId,
              paymentId: payment.id,
              feeInstanceId: fi.id,
              amount: requested as unknown as Decimal,
            },
            select: { id: true },
          })
          const newPaid = toDecimal(fi.paidAmount).plus(requested)
          const fiCharge = getFeeInstanceCharge(fi)
          const newFiStatus = newPaid.gte(fiCharge) ? 'paid' : 'partial'
          await tx.feeInstance.update({
            where: { id: fi.id },
            data: { paidAmount: newPaid as unknown as Decimal, status: newFiStatus },
          })
          cumulativeAllocated = cumulativeAllocated.plus(requested)
          allocationResults.push({
            allocationId: allocation.id, feeInstanceId: fi.id,
            amount: requested.toString(), feeInstanceStatusAfter: newFiStatus,
          })

          await writeAudit(tx, ctx, {
            commandType: 'splitPayment.allocation',
            entityType: 'fee_instance', entityId: fi.id,
            before: {
              feeInstancePaidAmount: toDecimal(fi.paidAmount).toString(),
              feeInstanceStatus: fi.status,
            },
            after: {
              allocationId: allocation.id, paymentId: payment.id, feeInstanceId: fi.id,
              studentId: student.id, amount: requested.toString(),
              feeInstancePaidAmountAfter: newPaid.toString(),
              feeInstanceStatusAfter: newFiStatus,
            },
            amount: requested, idempotencyKey: effectiveKey,
          })
        }

        // Update the payment status.
        const totalAllocatedAfter = toDecimal(payment.amount).minus(paymentAvailable).plus(cumulativeAllocated)
        const paymentStatusAfter = totalAllocatedAfter.equals(toDecimal(payment.amount)) ? 'matched' : 'split'
        await tx.payment.update({
          where: { id: payment.id }, data: { status: paymentStatusAfter },
        })

        // Invariant checks (payment + all fee instances).
        const paymentInv = await checkPaymentInvariants(tx, payment.id)
        if (paymentInv) throw new Error(paymentInv)
        for (const { fi } of feeInstances) {
          const fiInv = await checkFeeInstanceInvariants(tx, fi.id)
          if (fiInv) throw new Error(fiInv)
        }

        // Top-level audit event for the split.
        await writeAudit(tx, ctx, {
          commandType: 'splitPayment',
          entityType: 'payment', entityId: payment.id,
          before: { paymentStatus: payment.status },
          after: {
            paymentId: payment.id, studentId: student.id,
            allocations: allocationResults,
            totalAllocated: cumulativeAllocated.toString(),
            paymentStatusAfter,
          },
          amount: cumulativeAllocated, idempotencyKey: effectiveKey,
        })

        return ok({
          paymentId: payment.id, studentId: student.id,
          allocations: allocationResults,
          totalAllocated: cumulativeAllocated.toString(),
          paymentStatusAfter,
          paymentRemaining: toDecimal(payment.amount).minus(totalAllocatedAfter).toString(),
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
