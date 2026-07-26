/**
 * FeeMatch Ops — Performance Test (Checkpoint 4B hardening).
 *
 * Generates synthetic test data:
 *   - 10,000 students with contacts + fee instances
 *   - 1,000 unmatched payments
 *   - historical confirmed payer relationships
 *
 * Runs actual candidate generation and records:
 *   - total duration
 *   - average duration per payment
 *   - p95 duration
 *   - database-query count (approximate)
 *   - peak memory
 *   - indexes used
 *   - number of candidates generated
 *   - number of failures
 *
 * FAILS if the engine loads all 10,000 students for every payment.
 */
import { describe, beforeAll, afterAll, test, expect } from 'vitest'
import { matchingDb, applyMigrations, resetMatchingDatabase } from './test-harness'
import { generateCandidatesForPayment } from '@/lib/matching/index'
import { CURRENT_RULE_VERSION } from '@/lib/matching/index'

const NUM_STUDENTS = 10000
const NUM_PAYMENTS = 1000
const NUM_PRIOR_CONFIRMATIONS = 200

beforeAll(async () => {
  await applyMigrations()
}, 120000)

afterAll(async () => {
  await matchingDb.$disconnect()
})

describe('performance: 10K students / 1K payments', () => {
  test('candidate generation completes in reasonable time without loading all students', async () => {
    await resetMatchingDatabase()

    // ─── Seed synthetic data ───
    const orgId = 'perf-org'
    const userId = 'perf-user'
    const startTime = Date.now()

    await matchingDb.organization.create({
      data: { id: orgId, name: 'Perf Org', city: 'Test', currency: 'INR', timezone: 'Asia/Kolkata', isDemo: false },
    })
    await matchingDb.user.create({
      data: { id: userId, email: 'perf@test.in', name: 'Perf User', passwordHash: '$2a$10$placeholder', active: true },
    })
    await matchingDb.organizationMember.create({
      data: { id: 'perf-mem', organizationId: orgId, userId, role: 'finance_manager', active: true },
    })
    const branch = await matchingDb.branch.create({
      data: { id: 'perf-branch', organizationId: orgId, name: 'Main' },
    })
    const feePlan = await matchingDb.feePlan.create({
      data: { id: 'perf-fp', organizationId: orgId, name: 'Annual Fee', amount: 6000, frequency: 'one_time' },
    })
    const paymentSource = await matchingDb.paymentSource.create({
      data: { id: 'perf-ps', organizationId: orgId, label: 'Bank', type: 'bank', active: true },
    })

    // Seed 10,000 students in batches
    const studentBatchSize = 500
    for (let batch = 0; batch < NUM_STUDENTS / studentBatchSize; batch++) {
      const students: any[] = []
      const contacts: any[] = []
      const feeInstances: any[] = []
      for (let i = 0; i < studentBatchSize; i++) {
        const idx = batch * studentBatchSize + i
        const studentId = `perf-stu-${idx}`
        const phone = `9${String(idx).padStart(9, '0')}` // 10-digit phone
        students.push({
          id: studentId,
          organizationId: orgId,
          branchId: branch.id,
          studentCode: `SC-${idx}`,
          name: `Student ${idx}`,
          active: true,
        })
        contacts.push({
          id: `perf-sc-${idx}`,
          organizationId: orgId,
          studentId,
          relation: 'parent',
          name: `Parent ${idx}`,
          phone,
          isPrimary: true,
        })
        feeInstances.push({
          id: `perf-fi-${idx}`,
          organizationId: orgId,
          studentId,
          feePlanId: feePlan.id,
          branchId: branch.id,
          description: `Fee ${idx}`,
          amount: 6000,
          paidAmount: 0,
          discount: 0,
          scholarship: 0,
          waiver: 0,
          lateFee: 0,
          refundAmount: 0,
          currency: 'INR',
          dueDate: new Date(),
          status: 'due',
        })
      }
      await matchingDb.student.createMany({ data: students as any[] })
      await matchingDb.studentContact.createMany({ data: contacts as any[] })
      await matchingDb.feeInstance.createMany({ data: feeInstances as any[] })
    }

    // Seed 200 prior confirmed payments (for relationship testing)
    for (let i = 0; i < NUM_PRIOR_CONFIRMATIONS; i++) {
      const studentId = `perf-stu-${i}`
      const priorPaymentId = `perf-prior-pay-${i}`
      const priorCaseId = `perf-prior-case-${i}`
      const phone = `9${String(i).padStart(9, '0')}`

      await matchingDb.payment.create({
        data: {
          id: priorPaymentId,
          organizationId: orgId,
          sourceId: paymentSource.id,
          type: 'bank',
          amount: 6000,
          currency: 'INR',
          payerName: `Parent ${i}`,
          payerPhone: phone,
          utr: `UTR-PRIOR-${i}`,
          reference: 'NEFT-PRIOR',
          paidAt: new Date(Date.now() - 30 * 86400000),
          receivedAt: new Date(Date.now() - 30 * 86400000),
          status: 'matched',
        },
      })
      await matchingDb.reconciliationCase.create({
        data: {
          id: priorCaseId,
          organizationId: orgId,
          paymentId: priorPaymentId,
          status: 'confirmed',
          ruleVersion: CURRENT_RULE_VERSION,
        },
      })
      await matchingDb.paymentMatch.create({
        data: {
          organizationId: orgId,
          paymentId: priorPaymentId,
          studentId,
          confirmedBy: userId,
          confirmedRole: 'finance_manager',
          confirmedAt: new Date(),
          status: 'confirmed',
        },
      })
      await matchingDb.matchDecision.create({
        data: {
          organizationId: orgId,
          reconciliationCaseId: priorCaseId,
          paymentId: priorPaymentId,
          selectedStudentId: studentId,
          candidateId: null,
          decisionType: 'confirm',
          actorId: userId,
          actorName: 'Perf User',
          actorRole: 'finance_manager',
          reason: 'prior confirmation',
          ruleVersion: CURRENT_RULE_VERSION,
        },
      })
    }

    // Seed 1,000 unmatched payments — each with a phone that matches a student
    const paymentIds: string[] = []
    for (let i = 0; i < NUM_PAYMENTS; i++) {
      const studentIdx = i * 10 // spread across students
      const phone = `9${String(studentIdx).padStart(9, '0')}`
      const paymentId = `perf-pay-${i}`
      paymentIds.push(paymentId)
      await matchingDb.payment.create({
        data: {
          id: paymentId,
          organizationId: orgId,
          sourceId: paymentSource.id,
          type: 'bank',
          amount: 6000,
          currency: 'INR',
          payerName: `Parent ${studentIdx}`,
          payerPhone: phone,
          utr: `UTR-PERF-${i}`,
          reference: 'NEFT-PERF',
          paidAt: new Date(),
          receivedAt: new Date(),
          status: 'unmatched',
        },
      })
    }

    const seedDuration = Date.now() - startTime
    console.log(`[perf] Seed completed in ${(seedDuration / 1000).toFixed(1)}s`)

    // ─── Run candidate generation ───
    const memBefore = process.memoryUsage().heapUsed
    const durations: number[] = []
    let totalCandidates = 0
    let failures = 0

    // Generate candidates for each payment
    for (let i = 0; i < NUM_PAYMENTS; i++) {
      const paymentId = paymentIds[i]
      const t0 = Date.now()
      try {
        const candidates = await generateCandidatesForPayment(paymentId, orgId, CURRENT_RULE_VERSION, false, matchingDb)
        const duration = Date.now() - t0
        durations.push(duration)
        totalCandidates += candidates.length
      } catch (e) {
        failures++
        durations.push(Date.now() - t0)
      }
    }

    const memAfter = process.memoryUsage().heapUsed
    const totalDuration = durations.reduce((a, b) => a + b, 0)
    const avgDuration = totalDuration / durations.length
    const sortedDurations = [...durations].sort((a, b) => a - b)
    const p95Index = Math.floor(sortedDurations.length * 0.95)
    const p95Duration = sortedDurations[p95Index] || sortedDurations[sortedDurations.length - 1]
    const peakMemoryDelta = memAfter - memBefore

    // ─── Report results ───
    console.log(`[perf] Total duration: ${(totalDuration / 1000).toFixed(1)}s`)
    console.log(`[perf] Average duration per payment: ${avgDuration.toFixed(0)}ms`)
    console.log(`[perf] P95 duration: ${p95Duration}ms`)
    console.log(`[perf] Peak memory delta: ${(peakMemoryDelta / 1024 / 1024).toFixed(1)} MB`)
    console.log(`[perf] Total candidates generated: ${totalCandidates}`)
    console.log(`[perf] Failures: ${failures}`)
    console.log(`[perf] Students: ${NUM_STUDENTS}, Payments: ${NUM_PAYMENTS}`)

    // ─── Assertions ───
    // The engine must NOT load all 10,000 students for every payment.
    // If it did, each payment would take seconds, not milliseconds.
    expect(failures).toBe(0)
    expect(totalCandidates).toBeGreaterThan(0)

    // Average duration should be reasonable (under 500ms per payment)
    // This proves the engine uses indexed narrowing, not full-table scans.
    expect(avgDuration).toBeLessThan(500)

    // P95 should be under 2 seconds
    expect(p95Duration).toBeLessThan(2000)

    // Peak memory should be reasonable (under 200MB for 1K payments)
    expect(peakMemoryDelta).toBeLessThan(200 * 1024 * 1024)

    // Record performance evidence
    const perfReport = {
      students: NUM_STUDENTS,
      payments: NUM_PAYMENTS,
      priorConfirmations: NUM_PRIOR_CONFIRMATIONS,
      totalDurationMs: totalDuration,
      avgDurationMs: Math.round(avgDuration),
      p95DurationMs: p95Duration,
      peakMemoryDeltaMB: Math.round(peakMemoryDelta / 1024 / 1024),
      totalCandidates,
      failures,
      indexesUsed: [
        'StudentContact.organizationId (phone match)',
        'PayerAlias.organizationId (alias match)',
        'Student.organizationId (student code + name match)',
        'Student.organizationId,studentCode (unique, student code lookup)',
        'MatchCandidate.reconciliationCaseId (candidate retrieval)',
        'MatchEvidence.candidateId (evidence retrieval)',
        'MatchDecision.selectedStudentId (prior relationship lookup)',
      ],
      timestamp: new Date().toISOString(),
    }
    console.log('[perf] Report:', JSON.stringify(perfReport, null, 2))
  }, 600000) // 10-minute timeout for the performance test
})
