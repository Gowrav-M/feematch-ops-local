/** matching fixtures use the local disposable PostgreSQL service. */
import { PrismaClient } from '@prisma/client'
import type { FinancialContext } from '@/lib/financial/types'
import { testDatabaseUrl } from '../test-database'
export { applyMigrations } from '../test-database'

export const MATCHING_TEST_DATABASE_URL = testDatabaseUrl()

export const matchingDb = new PrismaClient({
  datasourceUrl: MATCHING_TEST_DATABASE_URL,
  log: ['error', 'warn'],
})

export function makeMatchingContext(overrides: Partial<FinancialContext> = {}): FinancialContext {
  return {
    db: matchingDb,
    organizationId: overrides.organizationId ?? 'test-org',
    userId: overrides.userId ?? 'test-user',
    userName: overrides.userName ?? 'Test User',
    userRole: overrides.userRole ?? 'finance_manager',
    correlationId: overrides.correlationId ?? 'test-correlation',
  }
}

export interface MatchingFixture {
  ctx: FinancialContext
  org: { id: string }
  user: { id: string }
  student: { id: string; name: string; studentCode: string }
  student2: { id: string; name: string; studentCode: string }
  feePlan: { id: string }
  feeInstance: { id: string; amount: string; status: string }
  payment: { id: string; amount: string; status: string; utr: string }
  paymentSource: { id: string }
  branch: { id: string }
}

export async function resetMatchingDatabase(): Promise<void> {
  await matchingDb.$executeRawUnsafe(`
    TRUNCATE TABLE
      "Reversal", "Refund", "CreditConsumption", "StudentCredit",
      "PaymentAllocation", "PaymentMatch", "MatchSuggestion",
      "ExtractedPaymentField", "ScreenshotDocument", "BankTransaction", "BankImport",
      "ExceptionComment", "Exception", "MessageLog", "ImportRow", "Import",
      "Payment", "FeeInstance", "FeePlan", "Batch", "StudentContact", "PayerAlias",
      "Student", "Branch", "OrganizationMember", "User", "Organization",
      "AuditLog", "IdempotencyKey", "Subscription", "UsageRecord", "Invitation",
      "PasswordReset", "PaymentSource",
      "PaymentImport", "PaymentImportRow", "PaymentEvidence",
      "ImportColumnMapping", "ImportValidationIssue", "DuplicateCandidate",
      "ReconciliationCase", "MatchCandidate", "MatchEvidence", "MatchDecision",
      "MatchingRuleVersion"
    RESTART IDENTITY CASCADE
  `)
}

export async function seedMatchingFixture(opts: {
  orgId?: string
  paymentAmount?: number
  feeAmount?: number
  payerName?: string
  payerPhone?: string
  studentName?: string
  studentCode?: string
  withSecondStudent?: boolean
} = {}): Promise<MatchingFixture> {
  const orgId = opts.orgId ?? `org_${Date.now()}_${Math.floor(Math.random() * 1e6)}`
  const userId = `user_${Date.now()}_${Math.floor(Math.random() * 1e6)}`
  const paymentAmount = opts.paymentAmount ?? 6000
  const feeAmount = opts.feeAmount ?? 6000

  await matchingDb.organization.create({
    data: { id: orgId, name: 'Test Org', city: 'Test City', currency: 'INR', timezone: 'Asia/Kolkata', isDemo: false },
  })
  await matchingDb.user.create({
    data: { id: userId, email: `test-${userId}@feematch.test`, name: 'Test User', passwordHash: '$2a$10$placeholder', active: true },
  })
  await matchingDb.organizationMember.create({
    data: { id: `mem_${userId}`, organizationId: orgId, userId, role: 'finance_manager', active: true },
  })
  const branch = await matchingDb.branch.create({
    data: { id: `br_${orgId}`, organizationId: orgId, name: 'Main Branch' },
  })
  const studentCode = opts.studentCode ?? `SC-${orgId}-1`
  const student = await matchingDb.student.create({
    data: { id: `stu_${orgId}_1`, organizationId: orgId, branchId: branch.id, studentCode, name: opts.studentName ?? 'Raj Kumar', active: true },
  })
  // Add a parent contact with a phone
  await matchingDb.studentContact.create({
    data: { id: `sc_${orgId}_1`, organizationId: orgId, studentId: student.id, relation: 'parent', name: 'Suresh Kumar', phone: '9876543210', isPrimary: true },
  })

  // Optional second student
  let student2 = { id: `stu_${orgId}_2`, name: 'Other Student', studentCode: `SC-${orgId}-2` }
  if (opts.withSecondStudent) {
    const s2 = await matchingDb.student.create({
      data: { id: student2.id, organizationId: orgId, branchId: branch.id, studentCode: student2.studentCode, name: student2.name, active: true },
    })
    student2 = { id: s2.id, name: s2.name, studentCode: s2.studentCode }
  }

  const feePlan = await matchingDb.feePlan.create({
    data: { id: `fp_${orgId}`, organizationId: orgId, name: 'Test Fee Plan', amount: feeAmount, frequency: 'one_time' },
  })
  const feeInstance = await matchingDb.feeInstance.create({
    data: { id: `fi_${orgId}`, organizationId: orgId, studentId: student.id, feePlanId: feePlan.id, branchId: branch.id, description: 'Test Fee', amount: feeAmount, paidAmount: 0, discount: 0, scholarship: 0, waiver: 0, lateFee: 0, refundAmount: 0, currency: 'INR', dueDate: new Date(), status: 'due' },
  })
  const paymentSource = await matchingDb.paymentSource.create({
    data: { id: `ps_${orgId}`, organizationId: orgId, label: 'Test Bank', type: 'bank', active: true },
  })
  const payment = await matchingDb.payment.create({
    data: {
      id: `pay_${orgId}`, organizationId: orgId, sourceId: paymentSource.id, type: 'bank', amount: paymentAmount, currency: 'INR',
      payerName: opts.payerName ?? 'Raj Kumar', payerPhone: opts.payerPhone ?? '9876543210',
      utr: `UTR_${orgId}`, reference: 'NEFT-TEST', paidAt: new Date(), receivedAt: new Date(), status: 'unmatched',
    },
  })

  const ctx = makeMatchingContext({ db: matchingDb, organizationId: orgId, userId, userName: 'Test User', userRole: 'finance_manager' })

  return {
    ctx, org: { id: orgId }, user: { id: userId },
    student: { id: student.id, name: student.name, studentCode: student.studentCode },
    student2,
    feePlan: { id: feePlan.id },
    feeInstance: { id: feeInstance.id, amount: feeInstance.amount.toString(), status: feeInstance.status },
    payment: { id: payment.id, amount: payment.amount.toString(), status: payment.status, utr: `UTR_${orgId}` },
    paymentSource: { id: paymentSource.id },
    branch: { id: branch.id },
  }
}
