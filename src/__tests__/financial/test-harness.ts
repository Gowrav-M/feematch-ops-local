/** financial fixtures use the local disposable PostgreSQL service. */
import { PrismaClient } from '@prisma/client'
import type { FinancialContext } from '@/lib/financial/types'
import { testDatabaseUrl } from '../test-database'
export { applyMigrations } from '../test-database'

export const FINANCIAL_TEST_DATABASE_URL = testDatabaseUrl()

export const financialDb = new PrismaClient({
  datasourceUrl: FINANCIAL_TEST_DATABASE_URL,
  log: ['error', 'warn'],
})

/** Build a FinancialContext backed by the test Prisma client. */
export function makeFinancialContext(overrides: Partial<FinancialContext> = {}): FinancialContext {
  return {
    db: financialDb,
    organizationId: overrides.organizationId ?? 'test-org',
    userId: overrides.userId ?? 'test-user',
    userName: overrides.userName ?? 'Test User',
    userRole: overrides.userRole ?? 'finance_manager',
    correlationId: overrides.correlationId ?? 'test-correlation',
  }
}

export interface FinancialFixture {
  ctx: FinancialContext
  org: { id: string }
  user: { id: string }
  student: { id: string; name: string }
  feePlan: { id: string }
  feeInstance: {
    id: string
    amount: string
    paidAmount: string
    status: string
  }
  payment: {
    id: string
    amount: string
    status: string
    utr: string
  }
  paymentSource: { id: string }
}

/** Wipe ALL tenant rows from the financial test database. */
export async function resetFinancialDatabase(): Promise<void> {
  await financialDb.$executeRawUnsafe(`
    TRUNCATE TABLE
      "Reversal",
      "Refund",
      "CreditConsumption",
      "StudentCredit",
      "PaymentAllocation",
      "PaymentMatch",
      "MatchSuggestion",
      "ExtractedPaymentField",
      "ScreenshotDocument",
      "BankTransaction",
      "BankImport",
      "ExceptionComment",
      "Exception",
      "MessageLog",
      "ImportRow",
      "Import",
      "Payment",
      "FeeInstance",
      "FeePlan",
      "Batch",
      "StudentContact",
      "PayerAlias",
      "Student",
      "Branch",
      "OrganizationMember",
      "User",
      "Organization",
      "AuditLog",
      "IdempotencyKey",
      "Subscription",
      "UsageRecord",
      "Invitation",
      "PasswordReset",
      "PaymentSource"
    RESTART IDENTITY CASCADE
  `)
}

/** Seed a minimal fixture: org + user + student + fee plan + fee instance + payment. */
export async function seedFinancialFixture(opts: {
  orgId?: string
  userId?: string
  paymentAmount?: number
  feeAmount?: number
  paymentStatus?: string
  feeStatus?: string
  utr?: string
} = {}): Promise<FinancialFixture> {
  const orgId = opts.orgId ?? `org_${Date.now()}_${Math.floor(Math.random() * 1e6)}`
  const userId = opts.userId ?? `user_${Date.now()}_${Math.floor(Math.random() * 1e6)}`
  const paymentAmount = opts.paymentAmount ?? 6000
  const feeAmount = opts.feeAmount ?? 6000
  const utr = opts.utr ?? `UTR_${orgId}`

  await financialDb.organization.create({
    data: { id: orgId, name: 'Test Org', city: 'Test City', currency: 'INR', timezone: 'Asia/Kolkata', isDemo: false },
  })
  await financialDb.user.create({
    data: { id: userId, email: `test-${userId}@feematch.test`, name: 'Test User', passwordHash: '$2a$10$placeholder', active: true },
  })
  await financialDb.organizationMember.create({
    data: { id: `mem_${userId}`, organizationId: orgId, userId, role: 'finance_manager', active: true },
  })
  const branch = await financialDb.branch.create({
    data: { id: `br_${orgId}`, organizationId: orgId, name: 'Main Branch' },
  })
  const student = await financialDb.student.create({
    data: {
      id: `stu_${orgId}`, organizationId: orgId, branchId: branch.id,
      studentCode: `SC-${orgId}`, name: 'Test Student', active: true,
    },
  })
  const feePlan = await financialDb.feePlan.create({
    data: { id: `fp_${orgId}`, organizationId: orgId, name: 'Test Fee Plan', amount: feeAmount, frequency: 'one_time' },
  })
  const feeInstance = await financialDb.feeInstance.create({
    data: {
      id: `fi_${orgId}`, organizationId: orgId, studentId: student.id, feePlanId: feePlan.id,
      branchId: branch.id, description: 'Test Fee Instance', amount: feeAmount,
      paidAmount: 0, discount: 0, scholarship: 0, waiver: 0, lateFee: 0,
      refundAmount: 0, currency: 'INR', dueDate: new Date(),
      status: opts.feeStatus ?? 'due',
    },
  })
  const paymentSource = await financialDb.paymentSource.create({
    data: { id: `ps_${orgId}`, organizationId: orgId, label: 'Test Bank', type: 'bank', active: true },
  })
  const payment = await financialDb.payment.create({
    data: {
      id: `pay_${orgId}`, organizationId: orgId, sourceId: paymentSource.id,
      type: 'bank', amount: paymentAmount, currency: 'INR',
      payerName: 'Test Payer', payerPhone: '9999999999', utr, reference: 'NEFT-TEST',
      paidAt: new Date(), receivedAt: new Date(),
      status: opts.paymentStatus ?? 'unmatched',
    },
  })

  const ctx = makeFinancialContext({
    db: financialDb, organizationId: orgId, userId,
    userName: 'Test User', userRole: 'finance_manager',
  })

  return {
    ctx, org: { id: orgId }, user: { id: userId },
    student: { id: student.id, name: student.name },
    feePlan: { id: feePlan.id },
    feeInstance: { id: feeInstance.id, amount: feeInstance.amount.toString(), paidAmount: feeInstance.paidAmount.toString(), status: feeInstance.status },
    payment: { id: payment.id, amount: payment.amount.toString(), status: payment.status, utr },
    paymentSource: { id: paymentSource.id },
  }
}

/** Create an additional fee instance on an existing fixture's student. */
export async function addFeeInstance(
  fixture: Pick<FinancialFixture, 'ctx' | 'org' | 'student' | 'feePlan'>,
  opts: { amount?: number; status?: string; description?: string } = {}
): Promise<{ id: string; amount: string; paidAmount: string; status: string }> {
  const amount = opts.amount ?? 5000
  const fi = await financialDb.feeInstance.create({
    data: {
      id: `fi_${fixture.org.id}_${Math.floor(Math.random() * 1e6)}`,
      organizationId: fixture.org.id, studentId: fixture.student.id, feePlanId: fixture.feePlan.id,
      description: opts.description ?? 'Additional Fee Instance', amount,
      paidAmount: 0, discount: 0, scholarship: 0, waiver: 0, lateFee: 0,
      refundAmount: 0, currency: 'INR', dueDate: new Date(),
      status: opts.status ?? 'due',
    },
  })
  return { id: fi.id, amount: fi.amount.toString(), paidAmount: fi.paidAmount.toString(), status: fi.status }
}
