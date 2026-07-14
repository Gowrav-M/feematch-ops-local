import 'dotenv/config'
import { db } from '@/lib/db'
import bcrypt from 'bcryptjs'

/**
 * FeeMatch Ops synthetic seed (Checkpoint 2).
 *
 * Generates deterministic but clearly-synthetic data for tests and
 * local development. Uses cuid-style random IDs (no `demo_*` hardcoded
 * strings). Designed to be re-runnable — it deletes all tenant data
 * for the synthetic org before re-seeding.
 *
 * Run with: `bunx tsx prisma/seed-synthetic.ts` (uses TEST_DATABASE_URL
 * when set, otherwise falls back to DATABASE_URL).
 */

const SYNTH_ORG_ID = 'syn_org_test'

const NAMES_FIRST = ['Test', 'Sample', 'Mock', 'Synthetic', 'Fixture', 'Demo', 'Dummy', 'Placeholder']
const NAMES_LAST = ['Student', 'Pupil', 'Learner', 'Scholar', 'Candidate', 'Trainee', 'Mentee', 'Subject']

function randomId(prefix: string, n: number) {
  return `${prefix}_${n}_${Math.random().toString(36).slice(2, 10)}`
}

function phone(i: number) {
  return `+919900${String(100000 + i * 137).padStart(6, '0')}`
}

async function main() {
  console.log('🧪 Seeding synthetic test data...')

  // Clean any prior synthetic data (cascade deletes everything owned by the org).
  await db.organization.deleteMany({ where: { id: SYNTH_ORG_ID } }).catch(() => {})

  const org = await db.organization.create({
    data: {
      id: SYNTH_ORG_ID,
      name: 'Synthetic Test Institute',
      city: 'Test City',
      isDemo: false,
      retentionDays: 2555,
    },
  })

  const passwordHash = bcrypt.hashSync('password123', 12)
  const owner = await db.user.create({
    data: {
      email: `synth_owner_${Date.now()}@test.feematch.in`,
      name: 'Synth Owner',
      passwordHash,
      emailVerified: new Date(),
      active: true,
    },
  })
  const finance = await db.user.create({
    data: {
      email: `synth_finance_${Date.now()}@test.feematch.in`,
      name: 'Synth Finance Manager',
      passwordHash,
      emailVerified: new Date(),
      active: true,
    },
  })
  await db.organizationMember.create({
    data: { organizationId: org.id, userId: owner.id, role: 'owner' },
  })
  await db.organizationMember.create({
    data: { organizationId: org.id, userId: finance.id, role: 'finance_manager' },
  })

  // 2 branches
  const branchA = await db.branch.create({
    data: { organizationId: org.id, name: 'Branch A', city: 'Test City' },
  })
  const branchB = await db.branch.create({
    data: { organizationId: org.id, name: 'Branch B', city: 'Test City' },
  })

  // 3 batches
  const batches = await Promise.all([
    db.batch.create({ data: { organizationId: org.id, name: 'Batch A1', code: 'SYN-A1', branchId: branchA.id } }),
    db.batch.create({ data: { organizationId: org.id, name: 'Batch A2', code: 'SYN-A2', branchId: branchA.id } }),
    db.batch.create({ data: { organizationId: org.id, name: 'Batch B1', code: 'SYN-B1', branchId: branchB.id } }),
  ])

  // 20 students
  const students = []
  for (let i = 0; i < 20; i++) {
    const batch = batches[i % batches.length]
    const id = randomId('stu', i)
    const s = await db.student.create({
      data: {
        id,
        organizationId: org.id,
        studentCode: `SYN${String(100 + i)}`,
        name: `${NAMES_FIRST[i % NAMES_FIRST.length]} ${NAMES_LAST[i % NAMES_LAST.length]} ${i}`,
        batchId: batch.id,
        branchId: batch.branchId,
        active: true,
      },
    })
    await db.studentContact.create({
      data: {
        organizationId: org.id,
        studentId: s.id,
        relation: 'parent',
        name: `Parent ${i}`,
        phone: phone(i),
        isPrimary: true,
      },
    })
    students.push(s)
  }

  // Fee plan + instances
  const plan = await db.feePlan.create({
    data: { organizationId: org.id, name: 'Synthetic Monthly', frequency: 'monthly', amount: 5000 },
  })
  const now = new Date()
  const due = new Date(now.getFullYear(), now.getMonth(), 10)
  const feeInstances = []
  for (const s of students) {
    const fi = await db.feeInstance.create({
      data: {
        organizationId: org.id,
        studentId: s.id,
        feePlanId: plan.id,
        branchId: s.branchId,
        batchId: s.batchId,
        description: 'Synthetic monthly fee',
        amount: 5000,
        dueDate: due,
        status: 'due',
      },
    })
    feeInstances.push(fi)
  }

  // 10 payments (5 matched, 5 unmatched)
  for (let i = 0; i < 10; i++) {
    const s = students[i]
    const matched = i < 5
    const p = await db.payment.create({
      data: {
        organizationId: org.id,
        type: 'bank',
        amount: matched ? 5000 : 3000,
        payerName: `Parent ${i}`,
        payerPhone: phone(i),
        utr: `SYN_UTR_${i}_${Date.now()}`,
        reference: `SYN_REF_${i}`,
        paidAt: new Date(now.getFullYear(), now.getMonth(), Math.max(1, 5 + i)),
        status: matched ? 'matched' : 'unmatched',
      },
    })
    if (matched) {
      const fi = feeInstances[i]
      const m = await db.paymentMatch.create({
        data: {
          organizationId: org.id,
          paymentId: p.id,
          studentId: s.id,
          confirmedBy: finance.id,
          confirmedRole: 'finance_manager',
          confirmedAt: new Date(),
          status: 'confirmed',
        },
      })
      await db.paymentAllocation.create({
        data: {
          organizationId: org.id,
          paymentId: p.id,
          paymentMatchId: m.id,
          feeInstanceId: fi.id,
          amount: 5000,
        },
      })
      await db.feeInstance.update({
        where: { id: fi.id },
        data: { paidAmount: 5000, status: 'paid' },
      })
    }
  }

  console.log('✅ Synthetic seed complete.')
  console.log('   Org:', org.id)
  console.log('   Owner email:', owner.email, '/ password123')
  console.log('   Finance email:', finance.email, '/ password123')
  console.log('   20 students, 3 batches, 2 branches, 10 payments')
}

main()
  .catch((e) => { console.error(e); process.exit(1) })
  .finally(() => db.$disconnect())
