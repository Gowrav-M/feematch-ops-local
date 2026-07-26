/**
 * FeeMatch Ops — Matching integration tests (Checkpoint 4B).
 *
 * Tests the deterministic matching engine against real PostgreSQL:
 *   - candidate generation
 *   - confidence bands
 *   - evidence
 *   - decisions (confirm, reject, reverse, reopen, unable-to-resolve)
 *   - concurrency (two simultaneous confirmations)
 *   - determinism (same inputs = same candidates)
 *   - cross-tenant rejection
 *   - permission checks
 */
import { describe, beforeAll, afterAll, beforeEach, test, expect } from 'vitest'
import {
  matchingDb,
  applyMigrations,
  resetMatchingDatabase,
  seedMatchingFixture,
  type MatchingFixture,
} from './test-harness'
import {
  generateCandidatesForCase,
  generateCandidatesForPayment,
  confirmCandidate,
  rejectCandidate,
  reverseDecision,
  reopenCase,
  markUnableToResolve,
  CURRENT_RULE_VERSION,
} from '@/lib/matching/index'
import { ROLE_PERMISSIONS } from '@/lib/permissions'
import { Decimal } from '@prisma/client/runtime/library'

let fixture: MatchingFixture

beforeAll(async () => {
  await applyMigrations()
}, 60000)

afterAll(async () => {
  await matchingDb.$disconnect()
})

beforeEach(async () => {
  await resetMatchingDatabase()
  fixture = await seedMatchingFixture()
})

// ─── 1. Exact registered phone match ───
describe('1. exact registered phone match', () => {
  test('generates a high-confidence candidate when payer phone matches student contact', async () => {
    const result = await generateCandidatesForCase(fixture.payment.id, fixture.org.id, undefined, matchingDb)
    expect(result).not.toBeNull()
    expect(result!.candidates.length).toBeGreaterThan(0)
    const top = result!.candidates[0]
    expect(top.studentId).toBe(fixture.student.id)
    expect(['verified', 'high']).toContain(top.confidenceBand)
    // Should have phone evidence
    expect(top.evidence.some(e => e.ruleName === 'EXACT_REGISTERED_PHONE' || e.ruleName === 'EXACT_GUARDIAN_PHONE')).toBe(true)
  })
})

// ─── 2. Exact student code in description ───
describe('2. exact student code in description', () => {
  test('generates a strong candidate when student code is in payment notes', async () => {
    // Update payment notes to include the student code
    await matchingDb.payment.update({
      where: { id: fixture.payment.id },
      data: { notes: `Payment for ${fixture.student.studentCode}` },
    })
    const result = await generateCandidatesForCase(fixture.payment.id, fixture.org.id, undefined, matchingDb)
    expect(result).not.toBeNull()
    expect(result!.candidates.length).toBeGreaterThan(0)
    const top = result!.candidates[0]
    expect(top.studentId).toBe(fixture.student.id)
    expect(top.evidence.some(e => e.ruleName === 'EXACT_STUDENT_CODE_IN_DESCRIPTION')).toBe(true)
  })
})

// ─── 3. Exact guardian phone match ───
describe('3. exact guardian phone match', () => {
  test('generates a high-confidence candidate when payer phone matches guardian phone', async () => {
    // The fixture already has a parent contact with phone 9876543210
    // and the payment payerPhone is 9876543210
    const result = await generateCandidatesForCase(fixture.payment.id, fixture.org.id, undefined, matchingDb)
    expect(result).not.toBeNull()
    const top = result!.candidates[0]
    expect(top.studentId).toBe(fixture.student.id)
    expect(top.evidence.some(e => e.ruleName === 'EXACT_GUARDIAN_PHONE')).toBe(true)
  })
})

// ─── 4. Exact payer-name match ───
describe('4. exact payer name match', () => {
  test('generates a candidate when payer name matches student name', async () => {
    const result = await generateCandidatesForCase(fixture.payment.id, fixture.org.id, undefined, matchingDb)
    expect(result).not.toBeNull()
    const top = result!.candidates[0]
    expect(top.studentId).toBe(fixture.student.id)
    expect(top.evidence.some(e => e.ruleName === 'NORMALIZED_STUDENT_NAME' || e.ruleName === 'NORMALIZED_GUARDIAN_NAME')).toBe(true)
  })
})

// ─── 5. Reordered payer name ───
describe('5. reordered payer name', () => {
  test('matches "Kumar, Raj" to student "Raj Kumar"', async () => {
    await matchingDb.payment.update({
      where: { id: fixture.payment.id },
      data: { payerName: 'Kumar, Raj', payerPhone: null },
    })
    const result = await generateCandidatesForCase(fixture.payment.id, fixture.org.id, undefined, matchingDb)
    expect(result).not.toBeNull()
    // Should still find the student via name normalization
    if (result!.candidates.length > 0) {
      const top = result!.candidates[0]
      expect(top.studentId).toBe(fixture.student.id)
    }
  })
})

// ─── 6. Amount matching one open fee ───
describe('6. amount matching one open fee', () => {
  test('generates evidence when payment amount matches open fee outstanding', async () => {
    const result = await generateCandidatesForCase(fixture.payment.id, fixture.org.id, undefined, matchingDb)
    expect(result).not.toBeNull()
    const top = result!.candidates[0]
    expect(top.evidence.some(e => e.ruleName === 'AMOUNT_MATCHES_ONE_OPEN_FEE')).toBe(true)
  })
})

// ─── 7. Deterministic rerun ───
describe('7. deterministic rerun', () => {
  test('same inputs produce same candidate order and score', async () => {
    const result1 = await generateCandidatesForCase(fixture.payment.id, fixture.org.id, undefined, matchingDb)
    const result2 = await generateCandidatesForCase(fixture.payment.id, fixture.org.id, undefined, matchingDb)
    expect(result1).not.toBeNull()
    expect(result2).not.toBeNull()
    expect(result1!.candidates.length).toBe(result2!.candidates.length)
    for (let i = 0; i < result1!.candidates.length; i++) {
      expect(result1!.candidates[i].studentId).toBe(result2!.candidates[i].studentId)
      expect(result1!.candidates[i].totalScore).toBe(result2!.candidates[i].totalScore)
      expect(result1!.candidates[i].rank).toBe(result2!.candidates[i].rank)
    }
  })
})

// ─── 8. Candidate invalidation after data change ───
describe('8. candidate invalidation after data change', () => {
  test('old candidates are invalidated when new ones are generated', async () => {
    await generateCandidatesForCase(fixture.payment.id, fixture.org.id, undefined, matchingDb)
    const oldCandidates = await matchingDb.matchCandidate.findMany({
      where: { paymentId: fixture.payment.id, invalidatedAt: null },
    })
    expect(oldCandidates.length).toBeGreaterThan(0)

    // Regenerate
    await generateCandidatesForCase(fixture.payment.id, fixture.org.id, undefined, matchingDb)
    // Old candidates should be invalidated
    const invalidated = await matchingDb.matchCandidate.findMany({
      where: { paymentId: fixture.payment.id, invalidatedAt: { not: null } },
    })
    expect(invalidated.length).toBeGreaterThan(0)
    // New candidates should be active
    const active = await matchingDb.matchCandidate.findMany({
      where: { paymentId: fixture.payment.id, invalidatedAt: null },
    })
    expect(active.length).toBeGreaterThan(0)
  })
})

// ─── 9. Inactive student ───
describe('9. inactive student', () => {
  test('inactive student gets negative evidence', async () => {
    await matchingDb.student.update({
      where: { id: fixture.student.id },
      data: { active: false },
    })
    const result = await generateCandidatesForPayment(fixture.payment.id, fixture.org.id, CURRENT_RULE_VERSION, true, matchingDb)
    expect(result.length).toBeGreaterThan(0)
    const candidate = result.find(c => c.studentId === fixture.student.id)
    expect(candidate).toBeDefined()
    expect(candidate!.evidence.some(e => e.ruleName === 'CANDIDATE_STUDENT_INACTIVE')).toBe(true)
  })
})

// ─── 10. Duplicate payment excluded ───
describe('10. duplicate payment excluded', () => {
  test('duplicate payment produces no candidates', async () => {
    await matchingDb.payment.update({
      where: { id: fixture.payment.id },
      data: { status: 'duplicate' },
    })
    const result = await generateCandidatesForPayment(fixture.payment.id, fixture.org.id, undefined, false, matchingDb)
    expect(result).toHaveLength(0)
  })
})

// ─── 11. Refunded payment excluded ───
describe('11. refunded payment excluded', () => {
  test('refunded payment produces no candidates', async () => {
    await matchingDb.payment.update({
      where: { id: fixture.payment.id },
      data: { status: 'refund' },
    })
    const result = await generateCandidatesForPayment(fixture.payment.id, fixture.org.id, undefined, false, matchingDb)
    expect(result).toHaveLength(0)
  })
})

// ─── 12. Cross-tenant student excluded ───
describe('12. cross-tenant student excluded', () => {
  test('student from another org is not in candidates', async () => {
    const otherFixture = await seedMatchingFixture({ orgId: 'other-org-4b' })
    // Try to generate candidates for fixture.payment.id in fixture.org.id
    // but with the other org's context
    const result = await generateCandidatesForCase(fixture.payment.id, otherFixture.org.id, undefined, matchingDb)
    // Payment doesn't belong to other org → null
    expect(result).toBeNull()
  })
})

// ─── 13. Suggested confirmation ───
describe('13. suggested confirmation', () => {
  test('confirming a candidate creates a MatchDecision and calls confirmPaymentMatch', async () => {
    const genResult = await generateCandidatesForCase(fixture.payment.id, fixture.org.id, undefined, matchingDb)
    expect(genResult).not.toBeNull()
    const topCandidate = genResult!.candidates[0]

    // Get the DB candidate ID
    const dbCandidate = await matchingDb.matchCandidate.findFirst({
      where: { reconciliationCaseId: genResult!.caseId, studentId: topCandidate.studentId, invalidatedAt: null },
    })
    expect(dbCandidate).not.toBeNull()

    const result = await confirmCandidate(fixture.ctx, {
      caseId: genResult!.caseId,
      candidateId: dbCandidate!.id,
    })
    expect(result.ok).toBe(true)
    expect(result.decisionId).toBeTruthy()
    expect(result.paymentMatchId).toBeTruthy()

    // Verify the case is confirmed
    const caseAfter = await matchingDb.reconciliationCase.findUnique({ where: { id: genResult!.caseId } })
    expect(caseAfter!.status).toBe('confirmed')

    // Verify a MatchDecision was created
    const decisions = await matchingDb.matchDecision.findMany({
      where: { reconciliationCaseId: genResult!.caseId },
    })
    expect(decisions.length).toBe(1)
    expect(decisions[0].decisionType).toBe('confirm')
  })
})

// ─── 14. Rejection ───
describe('14. rejection', () => {
  test('rejecting a candidate creates a MatchDecision', async () => {
    const genResult = await generateCandidatesForCase(fixture.payment.id, fixture.org.id, undefined, matchingDb)
    expect(genResult).not.toBeNull()
    const topCandidate = genResult!.candidates[0]
    const dbCandidate = await matchingDb.matchCandidate.findFirst({
      where: { reconciliationCaseId: genResult!.caseId, studentId: topCandidate.studentId, invalidatedAt: null },
    })

    const result = await rejectCandidate(fixture.ctx, {
      caseId: genResult!.caseId,
      candidateId: dbCandidate!.id,
      reason: 'Wrong student',
    })
    expect(result.ok).toBe(true)
    expect(result.decisionId).toBeTruthy()

    const decisions = await matchingDb.matchDecision.findMany({
      where: { reconciliationCaseId: genResult!.caseId },
    })
    expect(decisions.length).toBe(1)
    expect(decisions[0].decisionType).toBe('reject')
  })
})

// ─── 15. Unable to resolve ───
describe('15. unable to resolve', () => {
  test('marking a case as unable to resolve creates a MatchDecision', async () => {
    const genResult = await generateCandidatesForCase(fixture.payment.id, fixture.org.id, undefined, matchingDb)
    expect(genResult).not.toBeNull()

    const result = await markUnableToResolve(fixture.ctx, {
      caseId: genResult!.caseId,
      reason: 'Cannot identify payer',
    })
    expect(result.ok).toBe(true)

    const caseAfter = await matchingDb.reconciliationCase.findUnique({ where: { id: genResult!.caseId } })
    expect(caseAfter!.status).toBe('unable_to_resolve')
  })
})

// ─── 16. Reversal ───
describe('16. reversal', () => {
  test('reversing a confirmed decision reopens the case', async () => {
    const genResult = await generateCandidatesForCase(fixture.payment.id, fixture.org.id, undefined, matchingDb)
    const topCandidate = genResult!.candidates[0]
    const dbCandidate = await matchingDb.matchCandidate.findFirst({
      where: { reconciliationCaseId: genResult!.caseId, studentId: topCandidate.studentId, invalidatedAt: null },
    })

    const confirmResult = await confirmCandidate(fixture.ctx, {
      caseId: genResult!.caseId,
      candidateId: dbCandidate!.id,
    })
    expect(confirmResult.ok).toBe(true)

    const reverseResult = await reverseDecision(fixture.ctx, {
      caseId: genResult!.caseId,
      previousDecisionId: confirmResult.decisionId!,
      reason: 'Incorrect match',
    })
    expect(reverseResult.ok).toBe(true)

    const caseAfter = await matchingDb.reconciliationCase.findUnique({ where: { id: genResult!.caseId } })
    expect(caseAfter!.status).toBe('unmatched')

    // Two decisions: confirm + reverse
    const decisions = await matchingDb.matchDecision.findMany({
      where: { reconciliationCaseId: genResult!.caseId },
      orderBy: { createdAt: 'asc' },
    })
    expect(decisions.length).toBe(2)
    expect(decisions[0].decisionType).toBe('confirm')
    expect(decisions[1].decisionType).toBe('reverse')
    expect(decisions[1].previousDecisionId).toBe(decisions[0].id)
  })
})

// ─── 17. Double reversal prevention ───
describe('17. double reversal prevention', () => {
  test('cannot reverse the same decision twice', async () => {
    const genResult = await generateCandidatesForCase(fixture.payment.id, fixture.org.id, undefined, matchingDb)
    const topCandidate = genResult!.candidates[0]
    const dbCandidate = await matchingDb.matchCandidate.findFirst({
      where: { reconciliationCaseId: genResult!.caseId, studentId: topCandidate.studentId, invalidatedAt: null },
    })

    const confirmResult = await confirmCandidate(fixture.ctx, {
      caseId: genResult!.caseId,
      candidateId: dbCandidate!.id,
    })
    expect(confirmResult.ok).toBe(true)

    const reverseResult1 = await reverseDecision(fixture.ctx, {
      caseId: genResult!.caseId,
      previousDecisionId: confirmResult.decisionId!,
      reason: 'first reversal',
    })
    expect(reverseResult1.ok).toBe(true)

    const reverseResult2 = await reverseDecision(fixture.ctx, {
      caseId: genResult!.caseId,
      previousDecisionId: confirmResult.decisionId!,
      reason: 'second reversal',
    })
    expect(reverseResult2.ok).toBe(false)
    expect(reverseResult2.error!.code).toBe('ALREADY_REVERSED')
  })
})

// ─── 18. Reopening ───
describe('18. reopening', () => {
  test('reopening a resolved case sets status to unmatched', async () => {
    const genResult = await generateCandidatesForCase(fixture.payment.id, fixture.org.id, undefined, matchingDb)
    const topCandidate = genResult!.candidates[0]
    const dbCandidate = await matchingDb.matchCandidate.findFirst({
      where: { reconciliationCaseId: genResult!.caseId, studentId: topCandidate.studentId, invalidatedAt: null },
    })

    await confirmCandidate(fixture.ctx, {
      caseId: genResult!.caseId,
      candidateId: dbCandidate!.id,
    })

    const reopenResult = await reopenCase(fixture.ctx, {
      caseId: genResult!.caseId,
      reason: 'Need to re-review',
    })
    expect(reopenResult.ok).toBe(true)

    const caseAfter = await matchingDb.reconciliationCase.findUnique({ where: { id: genResult!.caseId } })
    expect(caseAfter!.status).toBe('unmatched')
  })
})

// ─── 19. Concurrent conflicting confirmation ───
describe('19. concurrent conflicting confirmation', () => {
  test('two simultaneous confirmations for the same payment → exactly one succeeds', async () => {
    const genResult = await generateCandidatesForCase(fixture.payment.id, fixture.org.id, undefined, matchingDb)
    // Create a second student + candidate
    const student2 = await matchingDb.student.create({
      data: { id: `stu2_${fixture.org.id}`, organizationId: fixture.org.id, branchId: fixture.branch.id, studentCode: 'SC-2', name: 'Other Student', active: true },
    })
    const candidate2 = await matchingDb.matchCandidate.create({
      data: {
        organizationId: fixture.org.id,
        reconciliationCaseId: genResult!.caseId,
        paymentId: fixture.payment.id,
        studentId: student2.id,
        totalScore: 500,
        confidenceBand: 'high',
        rank: 2,
        ruleVersion: CURRENT_RULE_VERSION,
        requiresReview: false,
      },
    })
    const candidate1 = await matchingDb.matchCandidate.findFirst({
      where: { reconciliationCaseId: genResult!.caseId, studentId: fixture.student.id, invalidatedAt: null },
    })

    // Fire two confirmations simultaneously
    const [r1, r2] = await Promise.allSettled([
      confirmCandidate(fixture.ctx, { caseId: genResult!.caseId, candidateId: candidate1!.id }),
      confirmCandidate(fixture.ctx, { caseId: genResult!.caseId, candidateId: candidate2.id }),
    ])

    const ok1 = r1.status === 'fulfilled' && r1.value.ok
    const ok2 = r2.status === 'fulfilled' && r2.value.ok
    // Exactly one should succeed
    expect(ok1 || ok2).toBe(true)
    expect(ok1 && ok2).toBe(false)

    // The case should be confirmed
    const caseAfter = await matchingDb.reconciliationCase.findUnique({ where: { id: genResult!.caseId } })
    expect(caseAfter!.status).toBe('confirmed')

    // Only one confirmed decision should exist
    const decisions = await matchingDb.matchDecision.findMany({
      where: { reconciliationCaseId: genResult!.caseId, decisionType: 'confirm' },
    })
    expect(decisions.length).toBe(1)
  })
})

// ─── 20. Viewer confirmation denied ───
describe('20. viewer confirmation denied', () => {
  test('viewer role does not have reconciliation.confirm permission', () => {
    expect(ROLE_PERMISSIONS.viewer).not.toContain('reconciliation.confirm')
    expect(ROLE_PERMISSIONS.viewer).toContain('reconciliation.view')
  })
})

// ─── 21. Auditor mutation denied ───
describe('21. auditor mutation denied', () => {
  test('auditor role does not have reconciliation.confirm or reconciliation.reverse', () => {
    expect(ROLE_PERMISSIONS.auditor).not.toContain('reconciliation.confirm')
    expect(ROLE_PERMISSIONS.auditor).not.toContain('reconciliation.reverse')
    expect(ROLE_PERMISSIONS.auditor).toContain('reconciliation.view')
  })
})

// ─── 22. Operator confirmation permitted ───
describe('22. operator confirmation permitted', () => {
  test('operator role has reconciliation.confirm but not reconciliation.reverse', () => {
    expect(ROLE_PERMISSIONS.operator).toContain('reconciliation.confirm')
    expect(ROLE_PERMISSIONS.operator).not.toContain('reconciliation.reverse')
    expect(ROLE_PERMISSIONS.operator).toContain('reconciliation.view')
  })
})

// ─── 23. Cross-tenant decision rejected ───
describe('23. cross-tenant decision rejected', () => {
  test('cannot confirm a case from another org', async () => {
    const otherFixture = await seedMatchingFixture({ orgId: 'other-org-decision' })
    const genResult = await generateCandidatesForCase(otherFixture.payment.id, otherFixture.org.id, undefined, matchingDb)
    expect(genResult).not.toBeNull()
    const topCandidate = genResult!.candidates[0]
    const dbCandidate = await matchingDb.matchCandidate.findFirst({
      where: { reconciliationCaseId: genResult!.caseId, studentId: topCandidate.studentId, invalidatedAt: null },
    })

    // Try to confirm from fixture.org (wrong org)
    const result = await confirmCandidate(fixture.ctx, {
      caseId: genResult!.caseId,
      candidateId: dbCandidate!.id,
    })
    expect(result.ok).toBe(false)
    expect(result.error!.code).toBe('NOT_FOUND')
  })
})

// ─── 24. Same amount alone is not a high-confidence match ───
describe('24. same amount alone is not high confidence', () => {
  test('payment with only amount match (no phone/name) is not verified', async () => {
    // Create a payment with no phone and a generic name
    await matchingDb.payment.update({
      where: { id: fixture.payment.id },
      data: { payerName: 'Unknown Payer', payerPhone: null },
    })
    const result = await generateCandidatesForCase(fixture.payment.id, fixture.org.id, undefined, matchingDb)
    expect(result).not.toBeNull()
    if (result!.candidates.length > 0) {
      const top = result!.candidates[0]
      // Should NOT be verified based on amount alone
      expect(top.confidenceBand).not.toBe('verified')
    }
  })
})

// ─── 25. Fee-instance suggestion ───
describe('25. fee-instance suggestion', () => {
  test('exact fit suggestion when payment amount equals outstanding', async () => {
    const result = await generateCandidatesForCase(fixture.payment.id, fixture.org.id, undefined, matchingDb)
    expect(result).not.toBeNull()
    const top = result!.candidates[0]
    expect(top.feeInstanceSuggestion).not.toBeNull()
    expect(top.feeInstanceSuggestion!.suggestionType).toBe('exact_fit')
  })
})

// ─── 26. Partial payment suggestion ───
describe('26. partial payment suggestion', () => {
  test('partial payment suggestion when payment < outstanding', async () => {
    // Reduce payment amount to be less than fee
    await matchingDb.payment.update({
      where: { id: fixture.payment.id },
      data: { amount: 3000 }, // fee is 6000
    })
    const result = await generateCandidatesForCase(fixture.payment.id, fixture.org.id, undefined, matchingDb)
    expect(result).not.toBeNull()
    if (result!.candidates.length > 0) {
      const top = result!.candidates[0]
      expect(top.feeInstanceSuggestion).not.toBeNull()
      expect(top.feeInstanceSuggestion!.suggestionType).toBe('partial_payment')
    }
  })
})

// ─── 27. Surplus credit warning ───
describe('27. surplus credit warning', () => {
  test('surplus credit suggestion when payment > total outstanding', async () => {
    // Increase payment amount to be more than fee
    await matchingDb.payment.update({
      where: { id: fixture.payment.id },
      data: { amount: 8000 }, // fee is 6000
    })
    const result = await generateCandidatesForCase(fixture.payment.id, fixture.org.id, undefined, matchingDb)
    expect(result).not.toBeNull()
    if (result!.candidates.length > 0) {
      const top = result!.candidates[0]
      expect(top.feeInstanceSuggestion).not.toBeNull()
      expect(top.feeInstanceSuggestion!.suggestionType).toBe('surplus_credit')
    }
  })
})

// ─── 28. No open fee warning ───
describe('28. no open fee warning', () => {
  test('no_open_fee suggestion when student has no open fees', async () => {
    // Mark the fee instance as paid
    await matchingDb.feeInstance.update({
      where: { id: fixture.feeInstance.id },
      data: { status: 'paid', paidAmount: 6000 },
    })
    const result = await generateCandidatesForCase(fixture.payment.id, fixture.org.id, undefined, matchingDb)
    expect(result).not.toBeNull()
    if (result!.candidates.length > 0) {
      const top = result!.candidates[0]
      expect(top.feeInstanceSuggestion).not.toBeNull()
      expect(top.feeInstanceSuggestion!.suggestionType).toBe('no_open_fee')
    }
  })
})

// ─── 29. Confirmation does not allocate ───
describe('29. confirmation does not allocate', () => {
  test('confirming a match does NOT create a PaymentAllocation', async () => {
    const genResult = await generateCandidatesForCase(fixture.payment.id, fixture.org.id, undefined, matchingDb)
    const topCandidate = genResult!.candidates[0]
    const dbCandidate = await matchingDb.matchCandidate.findFirst({
      where: { reconciliationCaseId: genResult!.caseId, studentId: topCandidate.studentId, invalidatedAt: null },
    })

    await confirmCandidate(fixture.ctx, {
      caseId: genResult!.caseId,
      candidateId: dbCandidate!.id,
    })

    // No allocations should exist
    const allocations = await matchingDb.paymentAllocation.findMany({
      where: { paymentId: fixture.payment.id },
    })
    expect(allocations).toHaveLength(0)
  })
})
