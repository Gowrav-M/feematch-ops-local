/**
 * FeeMatch Ops — Matching test harness (Checkpoint 4B).
 *
 * Reuses the embedded PostgreSQL 18 cluster on port 5434.
 */
import { PrismaClient } from '@prisma/client'
import { execSync } from 'child_process'
import { existsSync, mkdirSync, appendFileSync } from 'fs'
import { spawnSync } from 'child_process'
import { Client } from 'pg'
import type { FinancialContext } from '@/lib/financial/types'

const MATCHING_TEST_PORT = 5434
const MATCHING_TEST_DATA_DIR = '/tmp/feematch_matching_pg'
const MATCHING_TEST_DB = 'feematch_match_test'
const NATIVE_DIR = '/home/z/my-project/node_modules/@embedded-postgres/linux-x64/native'
const BIN_DIR = `${NATIVE_DIR}/bin`
const LIB_DIR = `${NATIVE_DIR}/lib`

export const MATCHING_TEST_DATABASE_URL = `postgresql://postgres@127.0.0.1:${MATCHING_TEST_PORT}/${MATCHING_TEST_DB}?schema=public`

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
    host: '127.0.0.1', port: MATCHING_TEST_PORT, user: 'postgres', database: 'postgres',
    connectionTimeoutMillis: 5000,
  })
  await admin.connect()
  try {
    const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname=$1', [MATCHING_TEST_DB])
    if (rowCount === 0) {
      await admin.query(`CREATE DATABASE ${MATCHING_TEST_DB}`)
    }
  } finally {
    await admin.end()
  }
}

export async function ensureClusterStarted(): Promise<void> {
  if (clusterStarted) return

  if (!existsSync(`${MATCHING_TEST_DATA_DIR}/PG_VERSION`)) {
    mkdirSync(MATCHING_TEST_DATA_DIR, { recursive: true })
    const init = run(`${BIN_DIR}/initdb`, [
      '-D', MATCHING_TEST_DATA_DIR, '-U', 'postgres', '--auth=trust', '--encoding=UTF8',
    ])
    if (init.status !== 0) {
      throw new Error(`initdb failed (code ${init.status}): stderr=${init.stderr}; stdout=${init.stdout}`)
    }
    appendFileSync(`${MATCHING_TEST_DATA_DIR}/postgresql.conf`,
      `\nlisten_addresses='127.0.0.1'\nport=${MATCHING_TEST_PORT}\nshared_buffers=32MB\nmax_connections=200\n`)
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
      '-D', MATCHING_TEST_DATA_DIR,
      '-l', '/tmp/feematch_matching_pg.log',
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
  execSync(`DATABASE_URL="${MATCHING_TEST_DATABASE_URL}" bunx prisma migrate deploy`, {
    stdio: 'pipe',
    timeout: 60000,
    env: { ...process.env, DATABASE_URL: MATCHING_TEST_DATABASE_URL },
  })
}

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
