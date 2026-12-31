/** ingestion fixtures use the local disposable PostgreSQL service. */
import { PrismaClient } from '@prisma/client'
import type { FinancialContext } from '@/lib/financial/types'
import { testDatabaseUrl } from '../test-database'
export { applyMigrations } from '../test-database'

export const INGESTION_TEST_DATABASE_URL = testDatabaseUrl()

export const ingestionDb = new PrismaClient({
  datasourceUrl: INGESTION_TEST_DATABASE_URL,
  log: ['error', 'warn'],
})

export function makeIngestionContext(overrides: Partial<FinancialContext> = {}): FinancialContext {
  return {
    db: ingestionDb,
    organizationId: overrides.organizationId ?? 'test-org',
    userId: overrides.userId ?? 'test-user',
    userName: overrides.userName ?? 'Test User',
    userRole: overrides.userRole ?? 'finance_manager',
    correlationId: overrides.correlationId ?? 'test-correlation',
  }
}

export interface IngestionFixture {
  ctx: FinancialContext
  org: { id: string }
  user: { id: string }
  student: { id: string; name: string }
  feePlan: { id: string }
  feeInstance: { id: string; amount: string; status: string }
  payment: { id: string; amount: string; status: string; utr: string }
  paymentSource: { id: string }
}

export async function resetIngestionDatabase(): Promise<void> {
  await ingestionDb.$executeRawUnsafe(`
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
      "ImportColumnMapping", "ImportValidationIssue", "DuplicateCandidate"
    RESTART IDENTITY CASCADE
  `)
}

export async function seedIngestionFixture(opts: {
  orgId?: string
  paymentAmount?: number
  feeAmount?: number
} = {}): Promise<IngestionFixture> {
  const orgId = opts.orgId ?? `org_${Date.now()}_${Math.floor(Math.random() * 1e6)}`
  const userId = `user_${Date.now()}_${Math.floor(Math.random() * 1e6)}`
  const paymentAmount = opts.paymentAmount ?? 6000
  const feeAmount = opts.feeAmount ?? 6000

  await ingestionDb.organization.create({
    data: { id: orgId, name: 'Test Org', city: 'Test City', currency: 'INR', timezone: 'Asia/Kolkata', isDemo: false },
  })
  await ingestionDb.user.create({
    data: { id: userId, email: `test-${userId}@feematch.test`, name: 'Test User', passwordHash: '$2a$10$placeholder', active: true },
  })
  await ingestionDb.organizationMember.create({
    data: { id: `mem_${userId}`, organizationId: orgId, userId, role: 'finance_manager', active: true },
  })
  const branch = await ingestionDb.branch.create({
    data: { id: `br_${orgId}`, organizationId: orgId, name: 'Main Branch' },
  })
  const student = await ingestionDb.student.create({
    data: { id: `stu_${orgId}`, organizationId: orgId, branchId: branch.id, studentCode: `SC-${orgId}`, name: 'Test Student', active: true },
  })
  const feePlan = await ingestionDb.feePlan.create({
    data: { id: `fp_${orgId}`, organizationId: orgId, name: 'Test Fee Plan', amount: feeAmount, frequency: 'one_time' },
  })
  const feeInstance = await ingestionDb.feeInstance.create({
    data: { id: `fi_${orgId}`, organizationId: orgId, studentId: student.id, feePlanId: feePlan.id, branchId: branch.id, description: 'Test Fee', amount: feeAmount, paidAmount: 0, discount: 0, scholarship: 0, waiver: 0, lateFee: 0, refundAmount: 0, currency: 'INR', dueDate: new Date(), status: 'due' },
  })
  const paymentSource = await ingestionDb.paymentSource.create({
    data: { id: `ps_${orgId}`, organizationId: orgId, label: 'Test Bank', type: 'bank', active: true },
  })
  const payment = await ingestionDb.payment.create({
    data: { id: `pay_${orgId}`, organizationId: orgId, sourceId: paymentSource.id, type: 'bank', amount: paymentAmount, currency: 'INR', payerName: 'Test Payer', payerPhone: '9999999999', utr: `UTR_${orgId}`, reference: 'NEFT-TEST', paidAt: new Date(), receivedAt: new Date(), status: 'unmatched' },
  })

  const ctx = makeIngestionContext({ db: ingestionDb, organizationId: orgId, userId, userName: 'Test User', userRole: 'finance_manager' })

  return {
    ctx, org: { id: orgId }, user: { id: userId },
    student: { id: student.id, name: student.name },
    feePlan: { id: feePlan.id },
    feeInstance: { id: feeInstance.id, amount: feeInstance.amount.toString(), status: feeInstance.status },
    payment: { id: payment.id, amount: payment.amount.toString(), status: payment.status, utr: `UTR_${orgId}` },
    paymentSource: { id: paymentSource.id },
  }
}

/**
 * Create a test CSV file and return its buffer.
 */
export function createCsvBuffer(rows: Record<string, string>[]): Buffer {
  if (rows.length === 0) return Buffer.from('')
  const headers = Object.keys(rows[0])
  const lines = [headers.join(',')]
  for (const row of rows) {
    lines.push(headers.map(h => {
      const v = row[h] ?? ''
      if (v.includes(',') || v.includes('"') || v.includes('\n')) {
        return `"${v.replace(/"/g, '""')}"`
      }
      return v
    }).join(','))
  }
  return Buffer.from(lines.join('\n'), 'utf-8')
}

/**
 * Create a test XLSX file and return its buffer.
 */
export async function createXlsxBuffer(rows: Record<string, string>[]): Promise<Buffer> {
  const ExcelJS = (await import('exceljs')).default
  const workbook = new ExcelJS.Workbook()
  const worksheet = workbook.addWorksheet('Sheet1')
  if (rows.length > 0) {
    const headers = Object.keys(rows[0])
    worksheet.addRow(headers)
    for (const row of rows) {
      worksheet.addRow(headers.map(h => row[h] ?? ''))
    }
  }
  const buffer = await workbook.xlsx.writeBuffer()
  return Buffer.from(buffer)
}
