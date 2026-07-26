import 'dotenv/config'
import { db } from '@/lib/db'
import bcrypt from 'bcryptjs'

/**
 * FeeMatch Ops seed (Checkpoint 5 — Safe Idempotent Demo Seed).
 *
 * Seeds two organisations to prove tenant isolation:
 *  1. "BrightMinds Academy (Demo)" — fully populated demo data, clearly labelled.
 *  2. "Sunrise Tutorials" — minimal, to prove it cannot see demo data.
 *
 * SAFETY:
 *   - Uses upsert with stable IDs for every record.
 *   - Does NOT delete any data. Does NOT delete unrelated organisations or users.
 *   - Can be run multiple times — each record is created once and updated on re-runs.
 *   - Record counts remain stable after the second run.
 *   - Refuses to run in production unless SEED_DEMO_DATA=true is set.
 *
 * All users have bcrypt-hashed passwords (password: `password123`) and
 * `emailVerified` timestamps. Roles use the new 6-role system:
 *   owner, admin, finance_manager, operator, viewer, auditor
 *
 * Run with: `bun run db:seed`
 */

// ── Safety guard ──────────────────────────────────────────────────────────────
// Reject in production unless SEED_DEMO_DATA=true is explicitly set.
if (process.env.NODE_ENV === 'production' && process.env.SEED_DEMO_DATA !== 'true') {
  console.error('❌ REFUSING TO SEED: NODE_ENV=production and SEED_DEMO_DATA is not "true".')
  console.error('   Demo data should never be seeded into a production database.')
  console.error('   If you understand the risk, set SEED_DEMO_DATA=true in your environment.')
  process.exit(1)
}

const DEMO_STUDENT_NAMES = [
  'Aarav Sharma', 'Diya Patel', 'Vihaan Reddy', 'Ananya Iyer', 'Arjun Nair',
  'Saanvi Gupta', 'Aditya Verma', 'Ishaan Khanna', 'Kavya Menon', 'Reyansh Rao',
  'Myra Joshi', 'Kabir Desai', 'Anika Pillai', 'Vivaan Mehta', 'Aadhya Agarwal',
  'Riya Chopra', 'Arnav Malhotra', 'Sara Kulkarni', 'Dhruv Bhat', 'Navya Sinha',
  'Yuvan Gowda', 'Ahaan Bose', 'Pari Saxena', 'Shaurya Rana', 'Avni Trivedi',
  'Atharv Jain', 'Sejal Pandey', 'Rohan Mathur', 'Tara Nair', 'Ira Sengupta',
]

const BATCHES = [
  { name: 'Foundation 10-A', code: 'FND-10A' },
  { name: 'Foundation 10-B', code: 'FND-10B' },
  { name: 'Crash Course 12-NEET', code: 'CC-12-NEET' },
]

const FIRST = ['Rajesh', 'Sunita', 'Anil', 'Priya', 'Vikram', 'Meena', 'Suresh', 'Lata', 'Mahesh', 'Geeta', 'Pradeep', 'Smita', 'Naveen', 'Anjali', 'Ramesh']
const LAST = ['Sharma', 'Patel', 'Reddy', 'Iyer', 'Nair', 'Gupta', 'Verma', 'Khanna', 'Menon', 'Rao', 'Joshi', 'Desai', 'Pillai', 'Mehta', 'Agarwal']

function phone(i: number) {
  // fictional but valid-format IN mobile numbers
  return `+9198${String(10000000 + i * 73711).slice(0, 8)}`
}

function pick<T>(arr: T[], i: number): T { return arr[i % arr.length] }

const PASSWORD_HASH = bcrypt.hashSync('password123', 12)

async function main() {
  console.log('🌱 Seeding FeeMatch Ops demo data (PostgreSQL)...')
  console.log('   Mode: safe upsert (non-destructive, idempotent)')

  // ── Demo org ──────────────────────────────────────────────
  const demoOrg = await db.organization.upsert({
    where: { id: 'org_demo_brightminds' },
    update: { retentionDays: 2555 },
    create: {
      id: 'org_demo_brightminds',
      name: 'BrightMinds Academy (Demo)',
      city: 'Pune',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      contactPerson: 'Demo Owner',
      isDemo: true,
      retentionDays: 2555,
    },
  })

  // ── Second org (isolation proof) ─────────────────────────
  const otherOrg = await db.organization.upsert({
    where: { id: 'org_other_institute' },
    update: { retentionDays: 2555 },
    create: {
      id: 'org_other_institute',
      name: 'Sunrise Tutorials',
      city: 'Nagpur',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      contactPerson: 'Other Owner',
      isDemo: false,
      retentionDays: 2555,
    },
  })

  // ── Users (with passwordHash + emailVerified) ────────────────
  const demoOwner = await db.user.upsert({
    where: { email: 'owner@demo.feematch.in' },
    update: { passwordHash: PASSWORD_HASH, emailVerified: new Date(), active: true },
    create: { email: 'owner@demo.feematch.in', name: 'Demo Owner', passwordHash: PASSWORD_HASH, emailVerified: new Date(), active: true },
  })
  const demoAccountant = await db.user.upsert({
    where: { email: 'finance@demo.feematch.in' },
    update: { passwordHash: PASSWORD_HASH, emailVerified: new Date(), active: true },
    create: { email: 'finance@demo.feematch.in', name: 'Demo Finance Manager', passwordHash: PASSWORD_HASH, emailVerified: new Date(), active: true },
  })
  const demoReviewer = await db.user.upsert({
    where: { email: 'operator@demo.feematch.in' },
    update: { passwordHash: PASSWORD_HASH, emailVerified: new Date(), active: true },
    create: { email: 'operator@demo.feematch.in', name: 'Demo Operator', passwordHash: PASSWORD_HASH, emailVerified: new Date(), active: true },
  })
  const demoReadonly = await db.user.upsert({
    where: { email: 'viewer@demo.feematch.in' },
    update: { passwordHash: PASSWORD_HASH, emailVerified: new Date(), active: true },
    create: { email: 'viewer@demo.feematch.in', name: 'Demo Viewer', passwordHash: PASSWORD_HASH, emailVerified: new Date(), active: true },
  })
  const demoAuditor = await db.user.upsert({
    where: { email: 'auditor@demo.feematch.in' },
    update: { passwordHash: PASSWORD_HASH, emailVerified: new Date(), active: true },
    create: { email: 'auditor@demo.feematch.in', name: 'Demo Auditor', passwordHash: PASSWORD_HASH, emailVerified: new Date(), active: true },
  })
  const otherOwner = await db.user.upsert({
    where: { email: 'owner@sunrise.in' },
    update: { passwordHash: PASSWORD_HASH, emailVerified: new Date(), active: true },
    create: { email: 'owner@sunrise.in', name: 'Sunrise Owner', passwordHash: PASSWORD_HASH, emailVerified: new Date(), active: true },
  })

  // ── Memberships (6-role system) ──────────────────────────
  await db.organizationMember.upsert({
    where: { organizationId_userId: { organizationId: demoOrg.id, userId: demoOwner.id } },
    update: { role: 'owner' },
    create: { organizationId: demoOrg.id, userId: demoOwner.id, role: 'owner' },
  })
  await db.organizationMember.upsert({
    where: { organizationId_userId: { organizationId: demoOrg.id, userId: demoAccountant.id } },
    update: { role: 'finance_manager' },
    create: { organizationId: demoOrg.id, userId: demoAccountant.id, role: 'finance_manager' },
  })
  await db.organizationMember.upsert({
    where: { organizationId_userId: { organizationId: demoOrg.id, userId: demoReviewer.id } },
    update: { role: 'operator' },
    create: { organizationId: demoOrg.id, userId: demoReviewer.id, role: 'operator' },
  })
  await db.organizationMember.upsert({
    where: { organizationId_userId: { organizationId: demoOrg.id, userId: demoReadonly.id } },
    update: { role: 'viewer' },
    create: { organizationId: demoOrg.id, userId: demoReadonly.id, role: 'viewer' },
  })
  await db.organizationMember.upsert({
    where: { organizationId_userId: { organizationId: demoOrg.id, userId: demoAuditor.id } },
    update: { role: 'auditor' },
    create: { organizationId: demoOrg.id, userId: demoAuditor.id, role: 'auditor' },
  })
  // demoOwner also belongs to otherOrg (to demo tenant switching & isolation)
  await db.organizationMember.upsert({
    where: { organizationId_userId: { organizationId: otherOrg.id, userId: demoOwner.id } },
    update: { role: 'owner' },
    create: { organizationId: otherOrg.id, userId: demoOwner.id, role: 'owner' },
  })
  await db.organizationMember.upsert({
    where: { organizationId_userId: { organizationId: otherOrg.id, userId: otherOwner.id } },
    update: { role: 'owner' },
    create: { organizationId: otherOrg.id, userId: otherOwner.id, role: 'owner' },
  })

  // ── Branches ─────────────────────────────────────────────
  const branchMain = await db.branch.upsert({
    where: { id: 'demo_branch_main' },
    update: {},
    create: { id: 'demo_branch_main', organizationId: demoOrg.id, name: 'FC Road', city: 'Pune' },
  })
  const branchKothrud = await db.branch.upsert({
    where: { id: 'demo_branch_kothrud' },
    update: {},
    create: { id: 'demo_branch_kothrud', organizationId: demoOrg.id, name: 'Kothrud', city: 'Pune' },
  })
  await db.branch.upsert({
    where: { id: 'other_branch_main' },
    update: {},
    create: { id: 'other_branch_main', organizationId: otherOrg.id, name: 'Main', city: 'Nagpur' },
  })

  // ── Batches ──────────────────────────────────────────────
  const batches = [] as { id: string; name: string; code: string; branchId: string }[]
  for (let i = 0; i < BATCHES.length; i++) {
    const b = BATCHES[i]
    const id = `demo_batch_${i}`
    await db.batch.upsert({
      where: { id },
      update: {},
      create: { id, organizationId: demoOrg.id, name: b.name, code: b.code, branchId: i === 2 ? branchKothrud.id : branchMain.id },
    })
    batches.push({ id, ...b, branchId: i === 2 ? branchKothrud.id : branchMain.id })
  }

  // ── Fee plans ────────────────────────────────────────────
  const planMonthly = await db.feePlan.upsert({
    where: { id: 'demo_plan_monthly' },
    update: {},
    create: { id: 'demo_plan_monthly', organizationId: demoOrg.id, name: 'Monthly Tuition', frequency: 'monthly', amount: 6000 },
  })
  const planQuarterly = await db.feePlan.upsert({
    where: { id: 'demo_plan_quarterly' },
    update: {},
    create: { id: 'demo_plan_quarterly', organizationId: demoOrg.id, name: 'Quarterly Tuition', frequency: 'quarterly', amount: 16000 },
  })
  const planOneTime = await db.feePlan.upsert({
    where: { id: 'demo_plan_onetime' },
    update: {},
    create: { id: 'demo_plan_onetime', organizationId: demoOrg.id, name: 'Registration (one-time)', frequency: 'one_time', amount: 2500 },
  })
  void planQuarterly
  void planOneTime

  // ── Students (30) ────────────────────────────────────────
  const students = [] as { id: string; code: string; name: string; batchId: string; branchId: string }[]
  for (let i = 0; i < 30; i++) {
    const id = `demo_student_${i}`
    const code = `BM${String(1001 + i)}`
    const batch = batches[i % batches.length]
    const branchId = batch.branchId
    await db.student.upsert({
      where: { id },
      update: {},
      create: {
        id,
        organizationId: demoOrg.id,
        studentCode: code,
        name: DEMO_STUDENT_NAMES[i],
        batchId: batch.id,
        branchId,
        active: i !== 12, // one inactive student (for exception demo)
      },
    })
    await db.studentContact.upsert({
      where: { id: `demo_contact_${i}` },
      update: {},
      create: {
        id: `demo_contact_${i}`,
        organizationId: demoOrg.id,
        studentId: id,
        relation: 'parent',
        name: `${pick(FIRST, i)} ${pick(LAST, i)}`,
        phone: phone(i),
        isPrimary: true,
      },
    })
    await db.consent.upsert({
      where: { organizationId_studentId_channel: { organizationId: demoOrg.id, studentId: id, channel: 'whatsapp' } },
      update: {},
      create: {
        organizationId: demoOrg.id,
        studentId: id,
        channel: 'whatsapp',
        status: i % 9 === 0 ? 'denied' : 'granted',
        method: 'import',
      },
    })
    students.push({ id, code, name: DEMO_STUDENT_NAMES[i], batchId: batch.id, branchId })
  }

  // ── Fee instances (monthly due this cycle) ───────────────
  const now = new Date()
  const dueThisMonth = new Date(now.getFullYear(), now.getMonth(), 10)
  const overdueDate = new Date(now.getFullYear(), now.getMonth() - 1, 5)
  for (let i = 0; i < students.length; i++) {
    const s = students[i]
    const fiId = `demo_fi_${i}_current`
    await db.feeInstance.upsert({
      where: { id: fiId },
      update: {},
      create: {
        id: fiId,
        organizationId: demoOrg.id,
        studentId: s.id,
        feePlanId: planMonthly.id,
        branchId: s.branchId,
        batchId: s.batchId,
        description: `Monthly tuition — ${now.toLocaleString('en-IN', { month: 'long' })}`,
        amount: 6000,
        dueDate: dueThisMonth,
        status: 'due',
      },
    })
    if (i % 4 === 0) {
      const fiOverdueId = `demo_fi_${i}_overdue`
      await db.feeInstance.upsert({
        where: { id: fiOverdueId },
        update: {},
        create: {
          id: fiOverdueId,
          organizationId: demoOrg.id,
          studentId: s.id,
          feePlanId: planMonthly.id,
          branchId: s.branchId,
          batchId: s.batchId,
          description: `Monthly tuition — ${overdueDate.toLocaleString('en-IN', { month: 'long' })}`,
          amount: 6000,
          lateFee: 500,
          dueDate: overdueDate,
          status: 'overdue',
        },
      })
    }
  }

  // ── Payment sources ──────────────────────────────────────
  const srcBank = await db.paymentSource.upsert({
    where: { id: 'demo_src_bank' },
    update: {},
    create: { id: 'demo_src_bank', organizationId: demoOrg.id, label: 'HDFC Current — 4521', type: 'bank' },
  })
  const srcUpi = await db.paymentSource.upsert({
    where: { id: 'demo_src_upi' },
    update: {},
    create: { id: 'demo_src_upi', organizationId: demoOrg.id, label: 'UPI — brightminds@hdfc', type: 'upi' },
  })
  const srcGateway = await db.paymentSource.upsert({
    where: { id: 'demo_src_gateway' },
    update: {},
    create: {
      id: 'demo_src_gateway',
      organizationId: demoOrg.id,
      label: 'Razorpay — Live',
      type: 'gateway',
      provider: 'razorpay',
      webhookSecret: 'demo_razorpay_secret_replace_in_prod',
    },
  })
  const srcCashfree = await db.paymentSource.upsert({
    where: { id: 'demo_src_cashfree' },
    update: {},
    create: {
      id: 'demo_src_cashfree',
      organizationId: demoOrg.id,
      label: 'Cashfree — Live',
      type: 'gateway',
      provider: 'cashfree',
      webhookSecret: 'demo_cashfree_secret_replace_in_prod',
    },
  })
  await db.paymentSource.upsert({
    where: { id: 'other_src_bank' },
    update: {},
    create: { id: 'other_src_bank', organizationId: otherOrg.id, label: 'SBI Current — 7788', type: 'bank' },
  })
  void srcCashfree

  // ── Message templates ────────────────────────────────────
  const templates = [
    { key: 'payment_received', name: 'Payment Received', body: 'Hi {{parent_name}}, we received ₹{{amount}} for {{student_name}} ({{student_code}}) on {{date}}. UTR: {{utr}}. Thank you! — BrightMinds', category: 'transactional' },
    { key: 'not_found', name: 'Payment Not Yet Found', body: 'Hi {{parent_name}}, we could not locate your payment of ₹{{amount}} yet. Please share the UTR/reference. — BrightMinds', category: 'transactional' },
    { key: 'send_utr', name: 'Please Send UTR', body: 'Hi {{parent_name}}, to confirm your payment of ₹{{amount}}, please reply with the UTR/transaction reference. — BrightMinds', category: 'transactional' },
    { key: 'partial', name: 'Partial Payment Received', body: 'Hi {{parent_name}}, we received ₹{{paid}} of ₹{{due}} for {{student_name}}. Remaining: ₹{{remaining}}. Due: {{due_date}}. — BrightMinds', category: 'transactional' },
    { key: 'remaining', name: 'Remaining Amount Reminder', body: 'Hi {{parent_name}}, remaining fee for {{student_name}} is ₹{{remaining}}. Kindly clear before {{due_date}}. — BrightMinds', category: 'reminder' },
    { key: 'upcoming', name: 'Upcoming Due Reminder', body: 'Hi {{parent_name}}, fee of ₹{{amount}} for {{student_name}} is due on {{due_date}}. — BrightMinds', category: 'reminder' },
    { key: 'overdue', name: 'Overdue Reminder', body: 'Hi {{parent_name}}, fee of ₹{{amount}} for {{student_name}} was due on {{due_date}} and is overdue. Please clear at the earliest. — BrightMinds', category: 'reminder' },
    { key: 'receipt', name: 'Receipt', body: 'Receipt: {{student_name}} ({{student_code}}) — ₹{{amount}} received via {{source}} on {{date}}. UTR: {{utr}}. Balance: ₹{{balance}}. — BrightMinds', category: 'transactional' },
    { key: 'promise_to_pay', name: 'Promise-to-Pay Confirmation', body: 'Hi {{parent_name}}, noted your promise to pay ₹{{amount}} by {{promise_date}} for {{student_name}}. — BrightMinds', category: 'reminder' },
  ]
  for (const t of templates) {
    await db.messageTemplate.upsert({
      where: { organizationId_key: { organizationId: demoOrg.id, key: t.key } },
      update: { body: t.body, approved: true },
      create: { organizationId: demoOrg.id, ...t, approved: true },
    })
  }

  // ── Bank import + transactions ───────────────────────────
  const bankImport = await db.bankImport.upsert({
    where: { id: 'demo_bankimport_1' },
    update: {},
    create: {
      id: 'demo_bankimport_1',
      organizationId: demoOrg.id,
      sourceId: srcBank.id,
      fileName: 'hdfc_stmt_oct.csv',
      rowCount: 25,
      status: 'complete',
    },
  })

  // ── Payments ─────────────────────────────────────────────
  // 20 matched, 3 partial, 5 unresolved exceptions, 2 duplicate screenshots, 1 duplicate UTR
  const matchedPayments = []
  for (let i = 0; i < 20; i++) {
    const s = students[i]
    const utr = `UTR${1000000 + i * 137}`
    const amount = 6000
    const paidAt = new Date(now.getFullYear(), now.getMonth(), Math.max(1, 5 + i))
    const source = i % 3 === 0 ? srcGateway : i % 3 === 1 ? srcUpi : srcBank
    const p = await db.payment.upsert({
      where: { id: `demo_payment_${i}` },
      update: {},
      create: {
        id: `demo_payment_${i}`,
        organizationId: demoOrg.id,
        sourceId: source.id,
        type: source.type,
        amount,
        payerName: `${pick(FIRST, i)} ${pick(LAST, i)}`,
        payerPhone: phone(i),
        utr,
        reference: `NEFT-${i}`,
        paidAt,
        receivedAt: paidAt,
        status: 'matched',
        gatewayEventId: source.type === 'gateway' ? `evt_${i}` : null,
      },
    })
    await db.bankTransaction.upsert({
      where: { id: `demo_bt_${i}` },
      update: {},
      create: {
        id: `demo_bt_${i}`,
        organizationId: demoOrg.id,
        bankImportId: bankImport.id,
        paymentId: p.id,
        amount,
        payerName: p.payerName!,
        payerAccount: `****${1000 + i}`,
        utr,
        reference: p.reference!,
        date: paidAt,
        reconciled: true,
      },
    })
    const match = await db.paymentMatch.upsert({
      where: { id: `demo_match_${i}` },
      update: {},
      create: {
        id: `demo_match_${i}`,
        organizationId: demoOrg.id,
        paymentId: p.id,
        studentId: s.id,
        confirmedBy: demoAccountant.id,
        confirmedRole: 'finance_manager',
        confirmedAt: paidAt,
        status: 'confirmed',
      },
    })
    const fi = await db.feeInstance.findFirst({
      where: { organizationId: demoOrg.id, studentId: s.id, status: { in: ['due', 'partial'] } },
    })
    if (fi) {
      await db.paymentAllocation.upsert({
        where: { id: `demo_alloc_${i}` },
        update: {},
        create: {
          id: `demo_alloc_${i}`,
          organizationId: demoOrg.id,
          paymentId: p.id,
          paymentMatchId: match.id,
          feeInstanceId: fi.id,
          amount,
        },
      })
      // Only update fee instance if it hasn't been paid yet (avoid double-updating on re-seed)
      if (fi.status === 'due') {
        await db.feeInstance.update({
          where: { id: fi.id },
          data: {
            paidAmount: amount,
            status: 'paid',
          },
        })
      }
    }
    matchedPayments.push(p)
  }

  // 3 partial payments (underpayments)
  for (let i = 20; i < 23; i++) {
    const s = students[i]
    const utr = `UTR${2000000 + i}`
    const amount = 3500
    const paidAt = new Date(now.getFullYear(), now.getMonth(), 8)
    const p = await db.payment.upsert({
      where: { id: `demo_payment_${i}` },
      update: {},
      create: {
        id: `demo_payment_${i}`,
        organizationId: demoOrg.id,
        sourceId: srcUpi.id,
        type: 'upi',
        amount,
        payerName: `${pick(FIRST, i)} ${pick(LAST, i)}`,
        payerPhone: phone(i),
        utr,
        reference: `UPI-${i}`,
        paidAt,
        receivedAt: paidAt,
        status: 'matched',
      },
    })
    const match = await db.paymentMatch.upsert({
      where: { id: `demo_match_${i}` },
      update: {},
      create: {
        id: `demo_match_${i}`,
        organizationId: demoOrg.id,
        paymentId: p.id,
        studentId: s.id,
        confirmedBy: demoAccountant.id,
        confirmedRole: 'finance_manager',
        confirmedAt: paidAt,
        status: 'confirmed',
      },
    })
    const fi = await db.feeInstance.findFirst({
      where: { organizationId: demoOrg.id, studentId: s.id, status: 'due' },
    })
    if (fi) {
      await db.paymentAllocation.upsert({
        where: { id: `demo_alloc_${i}` },
        update: {},
        create: {
          id: `demo_alloc_${i}`,
          organizationId: demoOrg.id,
          paymentId: p.id,
          paymentMatchId: match.id,
          feeInstanceId: fi.id,
          amount,
        },
      })
      if (fi.status === 'due') {
        await db.feeInstance.update({
          where: { id: fi.id },
          data: { paidAmount: amount, status: 'partial' },
        })
      }
    }
    await db.exception.upsert({
      where: { id: `demo_exc_underpayment_${i}` },
      update: {},
      create: {
        id: `demo_exc_underpayment_${i}`,
        organizationId: demoOrg.id,
        type: 'underpayment',
        severity: 'medium',
        paymentId: p.id,
        assignedTo: demoReviewer.id,
        status: 'open',
        suggestedAction: 'Request remaining ₹2500 from parent or split across fee instances.',
      },
    })
  }

  // unknown payer 1
  await db.payment.upsert({
    where: { id: 'demo_payment_unknown1' },
    update: {},
    create: {
      id: 'demo_payment_unknown1',
      organizationId: demoOrg.id,
      sourceId: srcBank.id,
      type: 'bank',
      amount: 6000,
      payerName: 'Rahul Unknown',
      payerPhone: '+919999900001',
      utr: 'UTR_UNKNOWN_1',
      reference: 'NEFT-UNK1',
      paidAt: new Date(now.getFullYear(), now.getMonth(), 6),
      status: 'unresolved',
    },
  })
  await db.exception.upsert({
    where: { id: 'demo_exc_unknown1' },
    update: {},
    create: {
      id: 'demo_exc_unknown1',
      organizationId: demoOrg.id,
      type: 'unknown_payer',
      severity: 'high',
      paymentId: 'demo_payment_unknown1',
      assignedTo: demoReviewer.id,
      status: 'open',
      suggestedAction: 'No student matches payer name/phone. Contact payer or mark as donation.',
    },
  })
  // unknown payer 2
  const pNoStudent = await db.payment.upsert({
    where: { id: 'demo_payment_unknown2' },
    update: {},
    create: {
      id: 'demo_payment_unknown2',
      organizationId: demoOrg.id,
      sourceId: srcBank.id,
      type: 'bank',
      amount: 16000,
      payerName: 'Suresh Kumar',
      payerPhone: '+919999900002',
      utr: 'UTR_UNKNOWN_2',
      reference: 'NEFT-UNK2',
      paidAt: new Date(now.getFullYear(), now.getMonth(), 7),
      status: 'unresolved',
    },
  })
  await db.bankTransaction.upsert({
    where: { id: 'demo_bt_unknown2' },
    update: {},
    create: {
      id: 'demo_bt_unknown2',
      organizationId: demoOrg.id,
      bankImportId: bankImport.id,
      paymentId: pNoStudent.id,
      amount: 16000,
      payerName: 'Suresh Kumar',
      payerAccount: '****5566',
      utr: 'UTR_UNKNOWN_2',
      reference: 'NEFT-UNK2',
      date: new Date(now.getFullYear(), now.getMonth(), 7),
      reconciled: false,
    },
  })
  await db.exception.upsert({
    where: { id: 'demo_exc_unknown2' },
    update: {},
    create: {
      id: 'demo_exc_unknown2',
      organizationId: demoOrg.id,
      type: 'bank_payment_no_student',
      severity: 'high',
      paymentId: pNoStudent.id,
      assignedTo: demoReviewer.id,
      status: 'open',
      suggestedAction: 'Bank credit present but no student identified. Request info from payer.',
    },
  })

  // duplicate UTR — since the (organizationId, utr) unique index enforces
  // uniqueness at the DB level, we model a "duplicate" by giving the second
  // payment a UTR with a `#DUP` suffix so the unique constraint is satisfied.
  // The duplicate-detection code looks for matching UTRs (case-insensitive)
  // so we still trigger the exception at the application layer.
  const dupUtr = matchedPayments[0].utr!
  const dupPayment = await db.payment.upsert({
    where: { id: 'demo_payment_dup' },
    update: {},
    create: {
      id: 'demo_payment_dup',
      organizationId: demoOrg.id,
      sourceId: srcUpi.id,
      type: 'upi',
      amount: 6000,
      payerName: matchedPayments[0].payerName!,
      payerPhone: matchedPayments[0].payerPhone!,
      utr: `${dupUtr}#DUP`,
      reference: 'UPI-DUP',
      paidAt: new Date(now.getFullYear(), now.getMonth(), 9),
      status: 'duplicate',
      notes: 'Suspected duplicate of payment ' + matchedPayments[0].id + ' (UTR ' + dupUtr + ')',
    },
  })
  await db.exception.upsert({
    where: { id: 'demo_exc_dup_utr' },
    update: {},
    create: {
      id: 'demo_exc_dup_utr',
      organizationId: demoOrg.id,
      type: 'duplicate_utr',
      severity: 'critical',
      paymentId: dupPayment.id,
      assignedTo: demoReviewer.id,
      status: 'open',
      suggestedAction: 'UTR already reconciled against another payment. Mark as duplicate.',
    },
  })

  // Screenshots — keep only if not already present (re-runnable)
  const ss1 = await db.screenshotDocument.upsert({
    where: { id: 'demo_ss_1' },
    update: {},
    create: {
      id: 'demo_ss_1',
      organizationId: demoOrg.id,
      fileName: 'screenshot_upi_1.png',
      storagePath: '/demo/screenshots/upi-1.png',
      mimeType: 'image/png',
      sizeBytes: 84210,
      uploadedBy: demoAccountant.id,
      linkedPaymentId: matchedPayments[0].id,
      status: 'verified',
    },
  })
  for (const [field, value, conf] of [
    ['payerName', matchedPayments[0].payerName!, 0.92],
    ['amount', String(matchedPayments[0].amount), 0.97],
    ['date', matchedPayments[0].paidAt.toISOString().slice(0, 10), 0.88],
    ['utr', matchedPayments[0].utr!, 0.95],
    ['recipient', 'brightminds@hdfc', 0.9],
    ['status', 'SUCCESS', 0.99],
  ] as const) {
    await db.extractedPaymentField.upsert({
      where: { id: `demo_epf_ss1_${field}` },
      update: {},
      create: { id: `demo_epf_ss1_${field}`, organizationId: demoOrg.id, screenshotId: ss1.id, field, value, confidence: conf, verified: true },
    })
  }
  const ss2 = await db.screenshotDocument.upsert({
    where: { id: 'demo_ss_2' },
    update: {},
    create: {
      id: 'demo_ss_2',
      organizationId: demoOrg.id,
      fileName: 'screenshot_orphan.png',
      storagePath: '/demo/screenshots/orphan.png',
      mimeType: 'image/png',
      sizeBytes: 79100,
      uploadedBy: demoAccountant.id,
      status: 'extracted',
    },
  })
  for (const [field, value, conf] of [
    ['payerName', 'Kavita Nair', 0.78],
    ['amount', '6000', 0.91],
    ['date', new Date(now.getFullYear(), now.getMonth(), 3).toISOString().slice(0, 10), 0.82],
    ['utr', 'UTR_ORPHAN_2', 0.86],
    ['recipient', 'brightminds@hdfc', 0.88],
    ['status', 'SUCCESS', 0.95],
  ] as const) {
    await db.extractedPaymentField.upsert({
      where: { id: `demo_epf_ss2_${field}` },
      update: {},
      create: { id: `demo_epf_ss2_${field}`, organizationId: demoOrg.id, screenshotId: ss2.id, field, value, confidence: conf, verified: false },
    })
  }
  await db.exception.upsert({
    where: { id: 'demo_exc_screenshot' },
    update: {},
    create: {
      id: 'demo_exc_screenshot',
      organizationId: demoOrg.id,
      type: 'screenshot_not_in_bank',
      severity: 'high',
      screenshotId: ss2.id,
      assignedTo: demoReviewer.id,
      status: 'open',
      suggestedAction: 'Screenshot shows success but no matching bank credit found. Request bank confirmation.',
    },
  })

  // Payer alias (historical)
  await db.payerAlias.upsert({
    where: { id: 'demo_alias_0' },
    update: {},
    create: { id: 'demo_alias_0', organizationId: demoOrg.id, studentId: students[0].id, aliasName: 'Rajesh Sharma (HDFC)', aliasPhone: phone(0), source: 'bank' },
  }).catch(() => {})

  // Message logs
  const tmplReceipt = await db.messageTemplate.findFirst({ where: { organizationId: demoOrg.id, key: 'receipt' } })
  if (tmplReceipt) {
    await db.messageLog.upsert({
      where: { id: 'demo_msglog_receipt_0' },
      update: {},
      create: {
        id: 'demo_msglog_receipt_0',
        organizationId: demoOrg.id,
        templateId: tmplReceipt.id,
        templateKey: 'receipt',
        studentId: students[0].id,
        paymentId: matchedPayments[0].id,
        recipientPhone: phone(0),
        body: 'Receipt: Aarav Sharma (BM1001) — ₹6000 received via upi on ' + matchedPayments[0].paidAt.toISOString().slice(0, 10) + '. UTR: ' + matchedPayments[0].utr + '. Balance: ₹0. — BrightMinds',
        deliveryState: 'read',
        readState: true,
        costCategory: 'transactional',
        sentBy: demoAccountant.id,
        sentAt: matchedPayments[0].paidAt,
      },
    })
  }

  // Audit logs
  for (let i = 0; i < 5; i++) {
    await db.auditLog.upsert({
      where: { id: `demo_audit_${i}` },
      update: {},
      create: {
        id: `demo_audit_${i}`,
        organizationId: demoOrg.id,
        actorId: demoAccountant.id,
        actorName: 'Demo Finance Manager',
        actorRole: 'finance_manager',
        action: 'payment.match.confirm',
        entityType: 'payment',
        entityId: matchedPayments[i].id,
        after: JSON.stringify({ studentId: students[i].id, amount: matchedPayments[i].amount.toString() }),
      },
    })
  }

  // Import history
  await db.import.upsert({
    where: { id: 'demo_import_students' },
    update: {},
    create: {
      id: 'demo_import_students',
      organizationId: demoOrg.id,
      type: 'students',
      fileName: 'students_oct.csv',
      status: 'committed',
      totalRows: 30,
      errorRows: 0,
      committedRows: 30,
      rollbackable: false,
      createdBy: demoOwner.id,
      committedAt: new Date(now.getFullYear(), now.getMonth() - 1, 1),
    },
  })
  await db.import.upsert({
    where: { id: 'demo_import_bank' },
    update: {},
    create: {
      id: 'demo_import_bank',
      organizationId: demoOrg.id,
      type: 'bank_statement',
      fileName: 'hdfc_stmt_oct.csv',
      status: 'committed',
      totalRows: 25,
      errorRows: 0,
      committedRows: 25,
      rollbackable: true,
      createdBy: demoAccountant.id,
      committedAt: new Date(now.getFullYear(), now.getMonth(), 2),
    },
  })

  // Subscription
  await db.subscription.upsert({
    where: { id: 'demo_sub' },
    update: {},
    create: { id: 'demo_sub', organizationId: demoOrg.id, plan: 'growth', studentSeats: 200, messageQuota: 1000, currentPeriodEnd: new Date(now.getFullYear() + 1, 0, 1) },
  })

  // Other org: one student + one payment (isolation proof)
  await db.student.upsert({
    where: { id: 'other_student_0' },
    update: {},
    create: {
      id: 'other_student_0',
      organizationId: otherOrg.id,
      studentCode: 'SR001',
      name: 'Other Student',
      branchId: 'other_branch_main',
      active: true,
    },
  })
  await db.payment.upsert({
    where: { id: 'other_payment_0' },
    update: {},
    create: {
      id: 'other_payment_0',
      organizationId: otherOrg.id,
      sourceId: 'other_src_bank',
      type: 'bank',
      amount: 999,
      payerName: 'Other Payer',
      paidAt: new Date(),
      status: 'matched',
    },
  })

  // NO Session creation — Auth.js manages sessions via JWT (Checkpoint 2).

  console.log('✅ Seed complete.')
  console.log('   Demo org:', demoOrg.id, '(', demoOrg.name, ')')
  console.log('   Other org:', otherOrg.id, '(', otherOrg.name, ')')
  console.log('   30 students, 3 batches, 20 matched + 3 partial + 5 exceptions, 2 screenshots')
  console.log('   Demo login: owner@demo.feematch.in / password123')
}

main()
  .catch((e) => { console.error(e); process.exit(1) })
  .finally(() => db.$disconnect())
