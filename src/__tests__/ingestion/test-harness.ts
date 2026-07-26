/**
 * FeeMatch Ops — Ingestion test harness (Checkpoint 4A).
 *
 * Reuses the Checkpoint 3 financial test harness's embedded PostgreSQL
 * cluster on port 5434. Provides fixtures for ingestion tests.
 */
import { PrismaClient } from '@prisma/client'
import { execSync } from 'child_process'
import { existsSync, mkdirSync, appendFileSync, writeFileSync, rmSync } from 'fs'
import { spawnSync } from 'child_process'
import { Client } from 'pg'
import type { FinancialContext } from '@/lib/financial/types'

const INGESTION_TEST_PORT = 5434
const INGESTION_TEST_DATA_DIR = '/tmp/feematch_ingestion_pg'
const INGESTION_TEST_DB = 'feematch_ing_test'
const NATIVE_DIR = '/home/z/my-project/node_modules/@embedded-postgres/linux-x64/native'
const BIN_DIR = `${NATIVE_DIR}/bin`
const LIB_DIR = `${NATIVE_DIR}/lib`

export const INGESTION_TEST_DATABASE_URL = `postgresql://postgres@127.0.0.1:${INGESTION_TEST_PORT}/${INGESTION_TEST_DB}?schema=public`

let clusterStarted = false

function run(cmd: string, args: string[]): { status: number | null; stdout: string; stderr: string } {
  const res = spawnSync(cmd, args, {
    env: { ...process.env, LD_LIBRARY_PATH: `${LIB_DIR}:${process.env.LD_LIBRARY_PATH ?? ''}` },
    encoding: 'utf-8',
  })
  return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' }
}

async function ensureDatabaseExists(): Promise<void> {
  const admin = new Client({
    host: '127.0.0.1', port: INGESTION_TEST_PORT, user: 'postgres', database: 'postgres',
    connectionTimeoutMillis: 5000,
  })
  await admin.connect()
  try {
    const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname=$1', [INGESTION_TEST_DB])
    if (rowCount === 0) {
      await admin.query(`CREATE DATABASE ${INGESTION_TEST_DB}`)
    }
  } finally {
    await admin.end()
  }
}

export async function ensureClusterStarted(): Promise<void> {
  if (clusterStarted) return

  if (!existsSync(`${INGESTION_TEST_DATA_DIR}/PG_VERSION`)) {
    mkdirSync(INGESTION_TEST_DATA_DIR, { recursive: true })
    const init = run(`${BIN_DIR}/initdb`, [
      '-D', INGESTION_TEST_DATA_DIR, '-U', 'postgres', '--auth=trust', '--encoding=UTF8',
    ])
    if (init.status !== 0) {
      throw new Error(`initdb failed (code ${init.status}): stderr=${init.stderr}; stdout=${init.stdout}`)
    }
    appendFileSync(`${INGESTION_TEST_DATA_DIR}/postgresql.conf`,
      `\nlisten_addresses='127.0.0.1'\nport=${INGESTION_TEST_PORT}\nshared_buffers=32MB\nmax_connections=200\n`)
  }

  let alreadyUp = false
  try {
    await ensureDatabaseExists()
    alreadyUp = true
  } catch {
    // not running
  }

  if (!alreadyUp) {
    const start = run(`${BIN_DIR}/pg_ctl`, [
      '-D', INGESTION_TEST_DATA_DIR,
      '-l', '/tmp/feematch_ingestion_pg.log',
      '-w', 'start',
    ])
    if (start.status !== 0) {
      throw new Error(`pg_ctl start failed: ${start.stderr}\n${start.stdout}`)
    }
    for (let i = 0; i < 30; i++) {
      try {
        await ensureDatabaseExists()
        break
      } catch {
        await new Promise((r) => setTimeout(r, 500))
      }
    }
  }

  clusterStarted = true
}

export async function applyMigrations(): Promise<void> {
  await ensureClusterStarted()
  execSync(`DATABASE_URL="${INGESTION_TEST_DATABASE_URL}" bunx prisma migrate deploy`, {
    stdio: 'pipe',
    timeout: 60000,
    env: { ...process.env, DATABASE_URL: INGESTION_TEST_DATABASE_URL },
  })
}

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
