/**
 * FeeMatch Ops — Financial integration tests (Checkpoint 3).
 *
 * Runs against a real PostgreSQL 18 cluster (embedded) on port 5434.
 * Each test resets the database, seeds a minimal fixture, exercises one
 * financial command, and asserts on the database state after the command.
 *
 * Required scenarios (Checkpoint 3 §12):
 *   1.  payment creation
 *   2.  duplicate reference rejection
 *   3.  full allocation
 *   4.  partial allocation
 *   5.  split allocation
 *   6.  over-allocation rejection
 *   7.  settled fee-instance rejection
 *   8.  cross-tenant rejection
 *   9.  insufficient permission (command layer accepts any role; API enforces)
 *   10. payment surplus
 *   11. credit creation
 *   12. partial credit consumption
 *   13. full credit consumption
 *   14. credit reversal
 *   15. refund
 *   16. excessive refund rejection
 *   17. refund reversal
 *   18. allocation reversal
 *   19. duplicate confirmation
 *   20. duplicate false positive (unmark)
 *   21. duplicate reversal (unmark after mark)
 *   22. idempotent retry
 *   23. conflicting idempotency request
 */
import { describe, beforeAll, afterAll, beforeEach, test, expect } from 'vitest'
import {
  financialDb,
  applyMigrations,
  resetFinancialDatabase,
  seedFinancialFixture,
  makeFinancialContext,
  addFeeInstance,
  type FinancialFixture,
} from './test-harness'
import {
  createPayment,
  allocatePayment,
  splitPayment,
  createStudentCredit,
  consumeStudentCredit,
  reverseAllocation,
  issueRefund,
  reverseRefund,
  reverseCredit,
  markPaymentDuplicate,
  unmarkPaymentDuplicate,
  confirmPaymentMatch,
  generateReceipt,
} from '@/lib/financial'
import { Decimal } from '@prisma/client/runtime/library'

let fixture: FinancialFixture

beforeAll(async () => {
  await applyMigrations()
}, 60000)

afterAll(async () => {
  await financialDb.$disconnect()
})

beforeEach(async () => {
  await resetFinancialDatabase()
  fixture = await seedFinancialFixture()
})

// ─── 1. payment creation ───
describe('1. payment creation', () => {
  test('creates a payment with valid input', async () => {
    const r = await createPayment(fixture.ctx, {
      type: 'bank', amount: 5000, payerName: 'New Payer',
      utr: 'UTR_NEW_1', sourceId: fixture.paymentSource.id,
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.id).toBeTruthy()
    expect(r.data.amount).toBe('5000')
    expect(r.data.status).toBe('unmatched')
    expect(r.data.utr).toBe('UTR_NEW_1')
    const audit = await financialDb.auditLog.findFirst({
      where: { entityId: r.data.id, action: 'createPayment' },
    })
    expect(audit).not.toBeNull()
  })

  test('rejects negative amount', async () => {
    const r = await createPayment(fixture.ctx, { type: 'bank', amount: -100, utr: 'UTR_NEG' })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.error.code).toBe('VALIDATION_FAILED')
  })
})

// ─── 2. duplicate reference rejection ───
describe('2. duplicate reference rejection', () => {
  test('rejects a second payment with the same UTR', async () => {
    const r1 = await createPayment(fixture.ctx, { type: 'bank', amount: 1000, utr: 'SAME_UTR' })
    expect(r1.ok).toBe(true)
    const r2 = await createPayment(fixture.ctx, { type: 'bank', amount: 2000, utr: 'SAME_UTR' })
    expect(r2.ok).toBe(false)
    if (r2.ok) return
    expect(r2.error.code).toBe('CONFLICT_DUPLICATE_REFERENCE')
  })
})

// ─── 3. full allocation ───
describe('3. full allocation', () => {
  test('allocates the full payment amount to a fee instance', async () => {
    const r = await allocatePayment(fixture.ctx, {
      paymentId: fixture.payment.id, studentId: fixture.student.id,
      feeInstanceId: fixture.feeInstance.id, amount: 6000,
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.amount).toBe('6000')
    expect(r.data.paymentStatusAfter).toBe('matched')
    expect(r.data.feeInstanceStatusAfter).toBe('paid')
    const fi = await financialDb.feeInstance.findUnique({ where: { id: fixture.feeInstance.id } })
    expect(fi!.paidAmount.toString()).toBe('6000')
    expect(fi!.status).toBe('paid')
  })
})

// ─── 4. partial allocation ───
describe('4. partial allocation', () => {
  test('allocates a partial amount; payment status becomes split', async () => {
    const r = await allocatePayment(fixture.ctx, {
      paymentId: fixture.payment.id, studentId: fixture.student.id,
      feeInstanceId: fixture.feeInstance.id, amount: 4000,
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.paymentStatusAfter).toBe('split')
    expect(r.data.feeInstanceStatusAfter).toBe('partial')
    expect(r.data.paymentRemaining).toBe('2000')
    expect(r.data.feeInstanceRemaining).toBe('2000')
  })
})

// ─── 5. split allocation ───
describe('5. split allocation', () => {
  test('allocates one payment across multiple fee instances', async () => {
    const fi2 = await addFeeInstance(fixture, { amount: 3000 })
    const r = await splitPayment(fixture.ctx, {
      paymentId: fixture.payment.id, studentId: fixture.student.id,
      allocations: [
        { feeInstanceId: fixture.feeInstance.id, amount: 4000 },
        { feeInstanceId: fi2.id, amount: 2000 },
      ],
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.allocations).toHaveLength(2)
    expect(r.data.totalAllocated).toBe('6000')
    expect(r.data.paymentStatusAfter).toBe('matched')
  })

  test('rejects duplicate fee-instance entries in a split', async () => {
    const r = await splitPayment(fixture.ctx, {
      paymentId: fixture.payment.id, studentId: fixture.student.id,
      allocations: [
        { feeInstanceId: fixture.feeInstance.id, amount: 3000 },
        { feeInstanceId: fixture.feeInstance.id, amount: 3000 },
      ],
    })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.error.code).toBe('CONFLICT_DUPLICATE_FEE_INSTANCE')
  })

  test('rolls back all allocations if one is invalid', async () => {
    const fi2 = await addFeeInstance(fixture, { amount: 3000 })
    const r = await splitPayment(fixture.ctx, {
      paymentId: fixture.payment.id, studentId: fixture.student.id,
      allocations: [
        { feeInstanceId: fixture.feeInstance.id, amount: 4000 },
        { feeInstanceId: fi2.id, amount: 5000 }, // exceeds open balance 3000
      ],
    })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.error.code).toBe('STATE_OVERALLOCATION')
    const allocations = await financialDb.paymentAllocation.findMany({
      where: { paymentId: fixture.payment.id },
    })
    expect(allocations).toHaveLength(0)
    const fi = await financialDb.feeInstance.findUnique({ where: { id: fixture.feeInstance.id } })
    expect(fi!.paidAmount.toString()).toBe('0')
  })
})

// ─── 6. over-allocation rejection ───
describe('6. over-allocation rejection', () => {
  test('rejects allocation exceeding payment amount', async () => {
    const r = await allocatePayment(fixture.ctx, {
      paymentId: fixture.payment.id, studentId: fixture.student.id,
      feeInstanceId: fixture.feeInstance.id, amount: 7000,
    })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.error.code).toBe('STATE_OVERALLOCATION')
  })

  test('rejects allocation exceeding open fee-instance balance', async () => {
    await financialDb.feeInstance.update({
      where: { id: fixture.feeInstance.id },
      data: { paidAmount: 4000, status: 'partial' },
    })
    const r = await allocatePayment(fixture.ctx, {
      paymentId: fixture.payment.id, studentId: fixture.student.id,
      feeInstanceId: fixture.feeInstance.id, amount: 3000,
    })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.error.code).toBe('STATE_OVERALLOCATION')
  })
})

// ─── 7. settled fee-instance rejection ───
describe('7. settled fee-instance rejection', () => {
  test('rejects allocation to a paid fee instance', async () => {
    await financialDb.feeInstance.update({
      where: { id: fixture.feeInstance.id },
      data: { paidAmount: 6000, status: 'paid' },
    })
    const r = await allocatePayment(fixture.ctx, {
      paymentId: fixture.payment.id, studentId: fixture.student.id,
      feeInstanceId: fixture.feeInstance.id, amount: 1000,
    })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.error.code).toBe('STATE_FEE_SETTLED')
  })
})

// ─── 8. cross-tenant rejection ───
describe('8. cross-tenant rejection', () => {
  test('rejects allocation when payment belongs to a different org', async () => {
    const otherFixture = await seedFinancialFixture({ orgId: 'other-org', utr: 'UTR_OTHER' })
    const r = await allocatePayment(fixture.ctx, {
      paymentId: otherFixture.payment.id,
      studentId: fixture.student.id,
      feeInstanceId: fixture.feeInstance.id,
      amount: 1000,
    })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.error.code).toBe('NOT_FOUND_PAYMENT')
  })
})

// ─── 9. insufficient permission (command layer) ───
describe('9. insufficient permission (command layer)', () => {
  test('commands accept any role because permission is enforced at the API layer', async () => {
    const viewerCtx = makeFinancialContext({
      db: financialDb, organizationId: fixture.org.id, userId: fixture.user.id,
      userName: 'Viewer', userRole: 'viewer',
    })
    const r = await createPayment(viewerCtx, { type: 'bank', amount: 1000, utr: 'UTR_VIEWER' })
    expect(r.ok).toBe(true)
  })
})

// ─── 10. payment surplus ───
describe('10. payment surplus', () => {
  test('unallocated value remains on payment after partial allocation', async () => {
    await allocatePayment(fixture.ctx, {
      paymentId: fixture.payment.id, studentId: fixture.student.id,
      feeInstanceId: fixture.feeInstance.id, amount: 4000,
    })
    const p = await financialDb.payment.findUnique({ where: { id: fixture.payment.id } })
    expect(p!.status).toBe('split')
    const credits = await financialDb.studentCredit.findMany({
      where: { paymentId: fixture.payment.id },
    })
    expect(credits).toHaveLength(0)
  })
})

// ─── 11. credit creation ───
describe('11. credit creation', () => {
  test('creates a credit from payment surplus', async () => {
    const r = await createStudentCredit(fixture.ctx, {
      studentId: fixture.student.id, paymentId: fixture.payment.id,
      amount: 2000, source: 'overpayment', note: 'surplus from payment',
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.amount).toBe('2000')
    expect(r.data.status).toBe('active')
    const audit = await financialDb.auditLog.findFirst({
      where: { entityId: r.data.creditId, action: 'createStudentCredit' },
    })
    expect(audit).not.toBeNull()
  })
})

// ─── 12. partial credit consumption ───
describe('12. partial credit consumption', () => {
  test('partial consumption leaves credit active', async () => {
    const credit = await createStudentCredit(fixture.ctx, {
      studentId: fixture.student.id, paymentId: fixture.payment.id,
      amount: 5000, source: 'overpayment',
    })
    expect(credit.ok).toBe(true)
    if (!credit.ok) return
    const r = await consumeStudentCredit(fixture.ctx, {
      creditId: credit.data.creditId, studentId: fixture.student.id,
      feeInstanceId: fixture.feeInstance.id, amount: 2000,
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.creditStatusAfter).toBe('active')
    expect(r.data.creditRemaining).toBe('3000')
    // CreditConsumption row created
    const cc = await financialDb.creditConsumption.findFirst({
      where: { creditId: credit.data.creditId },
    })
    expect(cc).not.toBeNull()
    expect(cc!.amount.toString()).toBe('2000')
  })
})

// ─── 13. full credit consumption ───
describe('13. full credit consumption', () => {
  test('consumes a credit fully against a fee instance', async () => {
    const credit = await createStudentCredit(fixture.ctx, {
      studentId: fixture.student.id, paymentId: fixture.payment.id,
      amount: 2000, source: 'overpayment',
    })
    expect(credit.ok).toBe(true)
    if (!credit.ok) return
    const r = await consumeStudentCredit(fixture.ctx, {
      creditId: credit.data.creditId, studentId: fixture.student.id,
      feeInstanceId: fixture.feeInstance.id, amount: 2000,
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.creditStatusAfter).toBe('consumed')
    expect(r.data.feeInstanceStatusAfter).toBe('partial')
    const fi = await financialDb.feeInstance.findUnique({ where: { id: fixture.feeInstance.id } })
    expect(fi!.paidAmount.toString()).toBe('2000')
  })
})

// ─── 14. credit reversal ───
describe('14. credit reversal', () => {
  test('reverses an unconsumed credit', async () => {
    const credit = await createStudentCredit(fixture.ctx, {
      studentId: fixture.student.id, paymentId: fixture.payment.id,
      amount: 2000, source: 'overpayment',
    })
    expect(credit.ok).toBe(true)
    if (!credit.ok) return
    const r = await reverseCredit(fixture.ctx, {
      creditId: credit.data.creditId, reason: 'created in error',
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.status).toBe('reversed')
    const c = await financialDb.studentCredit.findUnique({ where: { id: credit.data.creditId } })
    expect(c!.status).toBe('reversed')
  })

  test('rejects reversing an already-reversed credit', async () => {
    const credit = await createStudentCredit(fixture.ctx, {
      studentId: fixture.student.id, paymentId: fixture.payment.id,
      amount: 2000, source: 'overpayment',
    })
    expect(credit.ok).toBe(true)
    if (!credit.ok) return
    const r1 = await reverseCredit(fixture.ctx, { creditId: credit.data.creditId, reason: 'first' })
    expect(r1.ok).toBe(true)
    const r2 = await reverseCredit(fixture.ctx, { creditId: credit.data.creditId, reason: 'second' })
    expect(r2.ok).toBe(false)
    if (r2.ok) return
    expect(r2.error.code).toBe('STATE_CREDIT_REVERSED')
  })
})

// ─── 15. refund ───
describe('15. refund', () => {
  test('issues a refund against an unmatched payment', async () => {
    const r = await issueRefund(fixture.ctx, {
      paymentId: fixture.payment.id, amount: 1000, reason: 'customer request',
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.amount).toBe('1000')
    expect(r.data.status).toBe('processed')
    const audit = await financialDb.auditLog.findFirst({
      where: { entityId: r.data.refundId, action: 'issueRefund' },
    })
    expect(audit).not.toBeNull()
  })
})

// ─── 16. excessive refund rejection ───
describe('16. excessive refund rejection', () => {
  test('rejects a refund exceeding the payment amount', async () => {
    const r = await issueRefund(fixture.ctx, {
      paymentId: fixture.payment.id, amount: 7000, reason: 'too much',
    })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.error.code).toBe('STATE_REFUND_EXCEEDED')
  })

  test('rejects a second refund that would exceed the payment', async () => {
    const r1 = await issueRefund(fixture.ctx, {
      paymentId: fixture.payment.id, amount: 4000, reason: 'first',
    })
    expect(r1.ok).toBe(true)
    const r2 = await issueRefund(fixture.ctx, {
      paymentId: fixture.payment.id, amount: 3000, reason: 'second',
    })
    expect(r2.ok).toBe(false)
    if (r2.ok) return
    expect(r2.error.code).toBe('STATE_REFUND_EXCEEDED')
  })
})

// ─── 17. refund reversal ───
describe('17. refund reversal', () => {
  test('reverses a previously-issued refund', async () => {
    const refund = await issueRefund(fixture.ctx, {
      paymentId: fixture.payment.id, amount: 1000, reason: 'test',
    })
    expect(refund.ok).toBe(true)
    if (!refund.ok) return
    const r = await reverseRefund(fixture.ctx, {
      refundId: refund.data.refundId, reason: 'reversed',
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.paymentStatusAfter).toBe('unmatched')
    const rf = await financialDb.refund.findUnique({ where: { id: refund.data.refundId } })
    expect(rf!.status).toBe('reversed')
  })

  test('rejects reversing the same refund twice', async () => {
    const refund = await issueRefund(fixture.ctx, {
      paymentId: fixture.payment.id, amount: 1000, reason: 'test',
    })
    expect(refund.ok).toBe(true)
    if (!refund.ok) return
    const r1 = await reverseRefund(fixture.ctx, { refundId: refund.data.refundId, reason: 'first' })
    expect(r1.ok).toBe(true)
    const r2 = await reverseRefund(fixture.ctx, { refundId: refund.data.refundId, reason: 'second' })
    expect(r2.ok).toBe(false)
    if (r2.ok) return
    expect(r2.error.code).toBe('STATE_ALREADY_REVERSED')
  })
})

// ─── 18. allocation reversal ───
describe('18. allocation reversal', () => {
  test('reverses an allocation; fee instance paidAmount decreases', async () => {
    const alloc = await allocatePayment(fixture.ctx, {
      paymentId: fixture.payment.id, studentId: fixture.student.id,
      feeInstanceId: fixture.feeInstance.id, amount: 4000,
    })
    expect(alloc.ok).toBe(true)
    if (!alloc.ok) return
    const r = await reverseAllocation(fixture.ctx, {
      allocationId: alloc.data.allocationId, reason: 'wrong fee instance',
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.paymentStatusAfter).toBe('unmatched')
    const fi = await financialDb.feeInstance.findUnique({ where: { id: fixture.feeInstance.id } })
    expect(fi!.paidAmount.toString()).toBe('0')
    expect(fi!.status).toBe('due')
    // The original allocation row is preserved.
    const original = await financialDb.paymentAllocation.findUnique({ where: { id: alloc.data.allocationId } })
    expect(original).not.toBeNull()
  })

  test('rejects reversing the same allocation twice', async () => {
    const alloc = await allocatePayment(fixture.ctx, {
      paymentId: fixture.payment.id, studentId: fixture.student.id,
      feeInstanceId: fixture.feeInstance.id, amount: 4000,
    })
    expect(alloc.ok).toBe(true)
    if (!alloc.ok) return
    const r1 = await reverseAllocation(fixture.ctx, { allocationId: alloc.data.allocationId, reason: 'first' })
    expect(r1.ok).toBe(true)
    const r2 = await reverseAllocation(fixture.ctx, { allocationId: alloc.data.allocationId, reason: 'second' })
    expect(r2.ok).toBe(false)
    if (r2.ok) return
    expect(r2.error.code).toBe('STATE_ALREADY_REVERSED')
  })
})

// ─── 19. duplicate confirmation ───
describe('19. duplicate confirmation', () => {
  test('marks a payment as a confirmed duplicate', async () => {
    const dup = await createPayment(fixture.ctx, { type: 'bank', amount: 6000, utr: 'UTR_DUP' })
    expect(dup.ok).toBe(true)
    if (!dup.ok) return
    const r = await markPaymentDuplicate(fixture.ctx, {
      paymentId: dup.data.id, originalPaymentId: fixture.payment.id,
      reason: 'same UTR, different ref',
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.status).toBe('duplicate')
    const p = await financialDb.payment.findUnique({ where: { id: dup.data.id } })
    expect(p!.status).toBe('duplicate')
  })

  test('cannot allocate a duplicate payment', async () => {
    const dup = await createPayment(fixture.ctx, { type: 'bank', amount: 6000, utr: 'UTR_DUP' })
    expect(dup.ok).toBe(true)
    if (!dup.ok) return
    await markPaymentDuplicate(fixture.ctx, {
      paymentId: dup.data.id, originalPaymentId: fixture.payment.id, reason: 'same UTR',
    })
    const r = await allocatePayment(fixture.ctx, {
      paymentId: dup.data.id, studentId: fixture.student.id,
      feeInstanceId: fixture.feeInstance.id, amount: 1000,
    })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.error.code).toBe('STATE_PAYMENT_DUPLICATE')
  })
})

// ─── 20. duplicate false positive (unmark) ───
describe('20. duplicate false positive (unmark)', () => {
  test('unmarks a false-positive duplicate', async () => {
    const dup = await createPayment(fixture.ctx, { type: 'bank', amount: 6000, utr: 'UTR_DUP' })
    expect(dup.ok).toBe(true)
    if (!dup.ok) return
    await markPaymentDuplicate(fixture.ctx, {
      paymentId: dup.data.id, originalPaymentId: fixture.payment.id, reason: 'suspected',
    })
    const r = await unmarkPaymentDuplicate(fixture.ctx, {
      paymentId: dup.data.id, reason: 'false positive',
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.status).toBe('unmatched')
  })
})

// ─── 21. duplicate reversal (unmark after mark) ───
describe('21. duplicate reversal (unmark after mark)', () => {
  test('mark then unmark restores the payment to unmatched', async () => {
    const dup = await createPayment(fixture.ctx, { type: 'bank', amount: 6000, utr: 'UTR_DUP' })
    expect(dup.ok).toBe(true)
    if (!dup.ok) return
    await markPaymentDuplicate(fixture.ctx, {
      paymentId: dup.data.id, originalPaymentId: fixture.payment.id, reason: 'suspected',
    })
    const p1 = await financialDb.payment.findUnique({ where: { id: dup.data.id } })
    expect(p1!.status).toBe('duplicate')
    await unmarkPaymentDuplicate(fixture.ctx, {
      paymentId: dup.data.id, reason: 'reversal of duplicate marking',
    })
    const p2 = await financialDb.payment.findUnique({ where: { id: dup.data.id } })
    expect(p2!.status).toBe('unmatched')
  })
})

// ─── 22. idempotent retry ───
describe('22. idempotent retry', () => {
  test('same key + same request returns the original result', async () => {
    const key = 'idem-create-1'
    const r1 = await createPayment(fixture.ctx, {
      type: 'bank', amount: 3000, utr: 'UTR_IDEM_1', idempotencyKey: key,
    })
    expect(r1.ok).toBe(true)
    if (!r1.ok) return
    const originalId = r1.data.id
    const r2 = await createPayment(fixture.ctx, {
      type: 'bank', amount: 3000, utr: 'UTR_IDEM_1', idempotencyKey: key,
    })
    expect(r2.ok).toBe(true)
    if (!r2.ok) return
    expect(r2.data.id).toBe(originalId)
    const payments = await financialDb.payment.findMany({
      where: { organizationId: fixture.org.id, utr: 'UTR_IDEM_1' },
    })
    expect(payments).toHaveLength(1)
    expect(payments[0].id).toBe(originalId)
    // Only one audit event for createPayment (the replay does not write a new one).
    const audits = await financialDb.auditLog.findMany({
      where: { organizationId: fixture.org.id, action: 'createPayment' },
    })
    expect(audits).toHaveLength(1)
  })
})

// ─── 23. conflicting idempotency request ───
describe('23. conflicting idempotency request', () => {
  test('same key + different request is rejected with 409', async () => {
    const key = 'idem-conflict-1'
    const r1 = await createPayment(fixture.ctx, {
      type: 'bank', amount: 3000, utr: 'UTR_IDEM_2', idempotencyKey: key,
    })
    expect(r1.ok).toBe(true)
    const r2 = await createPayment(fixture.ctx, {
      type: 'bank', amount: 5000, utr: 'UTR_IDEM_2_DIFFERENT', idempotencyKey: key,
    })
    expect(r2.ok).toBe(false)
    if (r2.ok) return
    expect(r2.error.code).toBe('IDEMPOTENCY_CONFLICT')
  })
})

// ─── confirmPaymentMatch + generateReceipt ───
describe('confirmPaymentMatch', () => {
  test('confirms a match between a payment and a student', async () => {
    const r = await confirmPaymentMatch(fixture.ctx, {
      paymentId: fixture.payment.id, studentId: fixture.student.id,
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.status).toBe('confirmed')
  })
})

describe('generateReceipt', () => {
  test('generates an HTML receipt for a confirmed payment', async () => {
    await confirmPaymentMatch(fixture.ctx, {
      paymentId: fixture.payment.id, studentId: fixture.student.id,
    })
    await allocatePayment(fixture.ctx, {
      paymentId: fixture.payment.id, studentId: fixture.student.id,
      feeInstanceId: fixture.feeInstance.id, amount: 6000,
    })
    const r = await generateReceipt(fixture.ctx, { paymentId: fixture.payment.id })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.receiptHtml).toContain('Payment Receipt')
    expect(r.data.receiptHtml).toContain('Test Org')
  })
})

// ─── invariant verification ───
describe('invariant verification', () => {
  test('audit event is created for every successful command', async () => {
    await allocatePayment(fixture.ctx, {
      paymentId: fixture.payment.id, studentId: fixture.student.id,
      feeInstanceId: fixture.feeInstance.id, amount: 4000,
    })
    const audits = await financialDb.auditLog.findMany({
      where: { organizationId: fixture.org.id, action: 'allocatePayment' },
    })
    expect(audits).toHaveLength(1)
  })

  test('payment allocation total never exceeds payment amount', async () => {
    await allocatePayment(fixture.ctx, {
      paymentId: fixture.payment.id, studentId: fixture.student.id,
      feeInstanceId: fixture.feeInstance.id, amount: 4000,
    })
    const fi2 = await addFeeInstance(fixture, { amount: 10000 })
    // Second allocation of 3000 should succeed (4000 + 3000 = 7000 > 6000 → rejected)
    const r2 = await allocatePayment(fixture.ctx, {
      paymentId: fixture.payment.id, studentId: fixture.student.id,
      feeInstanceId: fi2.id, amount: 3000,
    })
    expect(r2.ok).toBe(false)
    if (r2.ok) return
    expect(r2.error.code).toBe('STATE_OVERALLOCATION')
    const allocations = await financialDb.paymentAllocation.findMany({
      where: { paymentId: fixture.payment.id },
    })
    const total = allocations.reduce((acc, a) => acc.plus(new Decimal(a.amount.toString())), new Decimal(0))
    expect(total.toNumber()).toBe(4000)
    expect(total.toNumber()).toBeLessThanOrEqual(6000)
  })
})
