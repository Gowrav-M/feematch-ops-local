/**
 * FeeMatch Ops — Financial concurrency tests (Checkpoint 3).
 *
 * Real PostgreSQL concurrency tests, executed against the dedicated
 * local PostgreSQL test database. Each test fires N concurrent commands against the same
 * payment / credit / refund and asserts that the financial invariants
 * hold after the dust settles.
 *
 * Required concurrency scenarios (Checkpoint 3 §12):
 *   1. simultaneous allocation — two requests against one ₹6,000 payment
 *      must never allocate more than ₹6,000 total
 *   2. five-way allocation stress test
 *   3. simultaneous credit consumption — two consumptions against one
 *      credit must never double-spend
 *   4. simultaneous refunds — two refunds must never exceed refundable
 *   5. concurrent same idempotency key — only one execution; the other
 *      either replays or gets IDEMPOTENCY_PENDING
 *   6. allocation and refund race — allocation + refund racing must not
 *      leave the payment in an inconsistent state
 */
import { describe, beforeAll, afterAll, beforeEach, test, expect } from 'vitest'
import {
  financialDb,
  applyMigrations,
  resetFinancialDatabase,
  seedFinancialFixture,
  addFeeInstance,
} from './test-harness'
import {
  allocatePayment,
  createStudentCredit,
  consumeStudentCredit,
  issueRefund,
  createPayment,
} from '@/lib/financial'
import { Decimal } from '@prisma/client/runtime/library'

beforeAll(async () => {
  await applyMigrations()
}, 60000)

afterAll(async () => {
  await financialDb.$disconnect()
})

beforeEach(async () => {
  await resetFinancialDatabase()
})

// ─── 1. simultaneous allocation ───
describe('1. simultaneous allocation', () => {
  test('two simultaneous ₹4,000 allocations against a ₹6,000 payment never exceed ₹6,000 total', async () => {
    const fixture = await seedFinancialFixture({ paymentAmount: 6000, feeAmount: 10000 })
    const fi2 = await addFeeInstance(fixture, { amount: 10000 })

    const [r1, r2] = await Promise.allSettled([
      allocatePayment(fixture.ctx, {
        paymentId: fixture.payment.id, studentId: fixture.student.id,
        feeInstanceId: fixture.feeInstance.id, amount: 4000,
      }),
      allocatePayment(fixture.ctx, {
        paymentId: fixture.payment.id, studentId: fixture.student.id,
        feeInstanceId: fi2.id, amount: 4000,
      }),
    ])

    const ok1 = r1.status === 'fulfilled' && r1.value.ok
    const ok2 = r2.status === 'fulfilled' && r2.value.ok
    expect(ok1 || ok2).toBe(true)
    // At most one can succeed with 4000 (the other would push total to 8000 > 6000).
    // Actually, since they race: one gets 4000, the other sees 2000 remaining and is rejected.
    expect(ok1 && ok2).toBe(false)

    const allocations = await financialDb.paymentAllocation.findMany({
      where: { paymentId: fixture.payment.id },
    })
    const total = allocations.reduce(
      (acc, a) => acc.plus(new Decimal(a.amount.toString())), new Decimal(0)
    )
    expect(total.lte(6000)).toBe(true)
    expect(total.toNumber()).toBe(4000) // exactly one succeeded
  })
})

// ─── 2. five-way allocation stress test ───
describe('2. five-way allocation stress test', () => {
  test('5 concurrent allocations of ₹2,000 each against a ₹6,000 payment — at most 3 succeed', async () => {
    const fixture = await seedFinancialFixture({ paymentAmount: 6000, feeAmount: 100000 })
    const extraFis = await Promise.all(
      Array.from({ length: 4 }, () => addFeeInstance(fixture, { amount: 100000 }))
    )
    const allFis = [fixture.feeInstance, ...extraFis]

    const results = await Promise.allSettled(
      allFis.map((fi, i) =>
        allocatePayment(fixture.ctx, {
          paymentId: fixture.payment.id, studentId: fixture.student.id,
          feeInstanceId: fi.id, amount: 2000, idempotencyKey: `alloc-conc-${i}`,
        })
      )
    )
    const successes = results.filter(
      (r) => r.status === 'fulfilled' && r.value.ok
    ).length
    expect(successes).toBeLessThanOrEqual(3) // 6000 / 2000 = 3 max
    expect(successes).toBeGreaterThanOrEqual(1)

    const allocations = await financialDb.paymentAllocation.findMany({
      where: { paymentId: fixture.payment.id },
    })
    const total = allocations.reduce(
      (acc, a) => acc.plus(new Decimal(a.amount.toString())), new Decimal(0)
    )
    expect(total.toNumber()).toBeLessThanOrEqual(6000)
    expect(total.toNumber()).toBe(successes * 2000)
  })
})

// ─── 3. simultaneous credit consumption ───
describe('3. simultaneous credit consumption', () => {
  test('two simultaneous consumptions of ₹4,000 against a ₹5,000 credit never double-spend', async () => {
    const fixture = await seedFinancialFixture({ paymentAmount: 10000, feeAmount: 100000 })
    const fi2 = await addFeeInstance(fixture, { amount: 100000 })

    const credit = await createStudentCredit(fixture.ctx, {
      studentId: fixture.student.id, paymentId: fixture.payment.id,
      amount: 5000, source: 'overpayment',
    })
    expect(credit.ok).toBe(true)
    if (!credit.ok) return

    const [r1, r2] = await Promise.allSettled([
      consumeStudentCredit(fixture.ctx, {
        creditId: credit.data.creditId, studentId: fixture.student.id,
        feeInstanceId: fixture.feeInstance.id, amount: 4000,
      }),
      consumeStudentCredit(fixture.ctx, {
        creditId: credit.data.creditId, studentId: fixture.student.id,
        feeInstanceId: fi2.id, amount: 4000,
      }),
    ])
    const ok1 = r1.status === 'fulfilled' && r1.value.ok
    const ok2 = r2.status === 'fulfilled' && r2.value.ok
    expect(ok1 || ok2).toBe(true)
    expect(ok1 && ok2).toBe(false) // only one can succeed (4000+4000=8000 > 5000)

    const c = await financialDb.studentCredit.findUnique({
      where: { id: credit.data.creditId },
    })
    expect(new Decimal(c!.consumedAmount.toString()).toNumber()).toBeLessThanOrEqual(5000)
    expect(new Decimal(c!.consumedAmount.toString()).toNumber()).toBe(4000)
  })
})

// ─── 4. simultaneous refunds ───
describe('4. simultaneous refunds', () => {
  test('two simultaneous ₹4,000 refunds against a ₹6,000 payment never exceed ₹6,000', async () => {
    const fixture = await seedFinancialFixture({ paymentAmount: 6000 })

    const [r1, r2] = await Promise.allSettled([
      issueRefund(fixture.ctx, {
        paymentId: fixture.payment.id, amount: 4000, reason: 'first',
      }),
      issueRefund(fixture.ctx, {
        paymentId: fixture.payment.id, amount: 4000, reason: 'second',
      }),
    ])
    const ok1 = r1.status === 'fulfilled' && r1.value.ok
    const ok2 = r2.status === 'fulfilled' && r2.value.ok
    expect(ok1 || ok2).toBe(true)
    expect(ok1 && ok2).toBe(false) // only one succeeds

    const refunds = await financialDb.refund.findMany({
      where: { paymentId: fixture.payment.id, status: 'processed' },
    })
    const total = refunds.reduce(
      (acc, r) => acc.plus(new Decimal(r.amount.toString())), new Decimal(0)
    )
    expect(total.toNumber()).toBeLessThanOrEqual(6000)
    expect(total.toNumber()).toBe(4000)
  })
})

// ─── 5. concurrent same idempotency key ───
describe('5. concurrent same idempotency key', () => {
  test('two simultaneous calls with the same key execute the command only once', async () => {
    const fixture = await seedFinancialFixture({ paymentAmount: 6000 })
    const key = 'idem-concurrent-1'

    const [r1, r2] = await Promise.allSettled([
      createPayment(fixture.ctx, {
        type: 'bank', amount: 3000, utr: 'UTR_CONCURRENT_IDEM', idempotencyKey: key,
      }),
      createPayment(fixture.ctx, {
        type: 'bank', amount: 3000, utr: 'UTR_CONCURRENT_IDEM', idempotencyKey: key,
      }),
    ])

    const ok1 = r1.status === 'fulfilled' && r1.value.ok
    const ok2 = r2.status === 'fulfilled' && r2.value.ok
    expect(ok1 || ok2).toBe(true)
    const codes = [r1, r2].map((r) =>
      r.status === 'fulfilled' ? (r.value.ok ? 'ok' : r.value.error?.code) : 'rejected'
    )
    // At most one payment row should exist.
    const payments = await financialDb.payment.findMany({
      where: { organizationId: fixture.org.id, utr: 'UTR_CONCURRENT_IDEM' },
    })
    expect(payments.length).toBe(1)
    // At least one of the responses should be ok.
    expect(codes.filter((c) => c === 'ok').length).toBeGreaterThanOrEqual(1)
  })
})

// ─── 6. allocation and refund race ───
describe('6. allocation and refund race', () => {
  test('simultaneous allocation + refund against the same payment leaves consistent state', async () => {
    const fixture = await seedFinancialFixture({ paymentAmount: 6000, feeAmount: 6000 })

    const [allocRes, refundRes] = await Promise.allSettled([
      allocatePayment(fixture.ctx, {
        paymentId: fixture.payment.id, studentId: fixture.student.id,
        feeInstanceId: fixture.feeInstance.id, amount: 6000,
      }),
      issueRefund(fixture.ctx, {
        paymentId: fixture.payment.id, amount: 1000, reason: 'race',
      }),
    ])

    const allocOk = allocRes.status === 'fulfilled' && allocRes.value.ok
    const refundOk = refundRes.status === 'fulfilled' && refundRes.value.ok
    expect(allocOk || refundOk).toBe(true)

    const payment = await financialDb.payment.findUnique({
      where: { id: fixture.payment.id },
      include: {
        allocations: { select: { id: true, amount: true } },
        refunds: { where: { status: 'processed' }, select: { amount: true } },
      },
    })
    const totalAllocated = payment!.allocations.reduce(
      (acc, a) => acc.plus(new Decimal(a.amount.toString())), new Decimal(0)
    )
    const totalRefunded = payment!.refunds.reduce(
      (acc, r) => acc.plus(new Decimal(r.amount.toString())), new Decimal(0)
    )
    // The invariant: allocation total + refund total cannot exceed payment amount.
    expect(totalAllocated.plus(totalRefunded).lte(6000)).toBe(true)
  })
})
