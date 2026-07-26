/**
 * FeeMatch Ops — Financial test harness (Checkpoint 3).
 *
 * Boots an embedded PostgreSQL 18 cluster on port 5434 (separate from the
 * dev cluster on 5433 so dev and tests can run in parallel), applies the
 * migration set, and exposes:
 *   - `financialDb` — a Prisma client bound to the test cluster
 *   - `makeFinancialContext()` — a `FinancialContext` for the seed org/user
 *   - `seedFinancialFixture()` — idempotent seed of an org, user, student,
 *     fee plan, fee instance, and a payment for use in tests
 *   - `resetFinancialDatabase()` — wipes all tenant rows between tests
 */
import { PrismaClient } from '@prisma/client'
import { execSync, spawnSync } from 'child_process'
import { existsSync, mkdirSync, appendFileSync } from 'fs'
import { Client } from 'pg'
import type { FinancialContext } from '@/lib/financial/types'

const FINANCIAL_TEST_PORT = 5434
const FINANCIAL_TEST_DATA_DIR = '/tmp/feematch_financial_pg'
const FINANCIAL_TEST_DB = 'feematch_fin_test'
const NATIVE_DIR = '/home/z/my-project/node_modules/@embedded-postgres/linux-x64/native'
const BIN_DIR = `${NATIVE_DIR}/bin`
const LIB_DIR = `${NATIVE_DIR}/lib`

export const FINANCIAL_TEST_DATABASE_URL = `postgresql://postgres@127.0.0.1:${FINANCIAL_TEST_PORT}/${FINANCIAL_TEST_DB}?schema=public`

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
    host: '127.0.0.1', port: FINANCIAL_TEST_PORT, user: 'postgres', database: 'postgres',
    connectionTimeoutMillis: 5000,
  })
  await admin.connect()
  try {
    const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname=$1', [FINANCIAL_TEST_DB])
    if (rowCount === 0) {
      await admin.query(`CREATE DATABASE ${FINANCIAL_TEST_DB}`)
    }
  } finally {
    await admin.end()
  }
}

/** Start the embedded PostgreSQL cluster on port 5434 if not already running. */
export async function ensureClusterStarted(): Promise<void> {
  if (clusterStarted) return

  if (!existsSync(`${FINANCIAL_TEST_DATA_DIR}/PG_VERSION`)) {
    mkdirSync(FINANCIAL_TEST_DATA_DIR, { recursive: true })
    const init = run(`${BIN_DIR}/initdb`, [
      '-D', FINANCIAL_TEST_DATA_DIR, '-U', 'postgres', '--auth=trust', '--encoding=UTF8',
    ])
    if (init.status !== 0) {
      throw new Error(`initdb failed (code ${init.status}): stderr=${init.stderr}; stdout=${init.stdout}`)
    }
    appendFileSync(`${FINANCIAL_TEST_DATA_DIR}/postgresql.conf`,
      `\nlisten_addresses='127.0.0.1'\nport=${FINANCIAL_TEST_PORT}\nshared_buffers=32MB\nmax_connections=200\n`)
  }

  // Check if postgres is already running on the port.
  let alreadyUp = false
  try {
    await ensureDatabaseExists()
    alreadyUp = true
  } catch {
    // not running — fall through to start
  }

  if (!alreadyUp) {
    const start = run(`${BIN_DIR}/pg_ctl`, [
      '-D', FINANCIAL_TEST_DATA_DIR,
      '-l', '/tmp/feematch_financial_pg.log',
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

/** Apply migrations to the test cluster (idempotent). */
export async function applyMigrations(): Promise<void> {
  await ensureClusterStarted()
  execSync(`DATABASE_URL="${FINANCIAL_TEST_DATABASE_URL}" bunx prisma migrate deploy`, {
    stdio: 'pipe',
    timeout: 60000,
    env: { ...process.env, DATABASE_URL: FINANCIAL_TEST_DATABASE_URL },
  })
}

/** Prisma client bound to the financial test cluster. */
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
