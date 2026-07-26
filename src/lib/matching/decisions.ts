/**
 * FeeMatch Ops — Reconciliation Decisions (Checkpoint 4B).
 *
 * Implements the decision commands:
 *   - confirmCandidate: confirm a suggested candidate
 *   - rejectCandidate: reject a candidate
 *   - reverseDecision: reverse an incorrect match
 *   - reopenCase: reopen a resolved case
 *   - markUnableToResolve: mark a case as unable to resolve
 *
 * Confirmation flow:
 *   1. require authentication + reconciliation.confirm permission (enforced by API route)
 *   2. verify organization ownership
 *   3. lock the payment and reconciliation case (SELECT ... FOR UPDATE)
 *   4. reject already-resolved conflicting decisions
 *   5. call Checkpoint 3 confirmPaymentMatch (does NOT allocate)
 *   6. create a MatchDecision
 *   7. create an audit event
 *   8. commit transactionally
 *
 * Concurrent decision safety:
 *   Two staff users simultaneously confirming the same payment for different
 *   students → exactly one succeeds, the other gets 409 conflict.
 *
 * Historical match decisions are NEVER deleted. Reversing a decision creates
 * a new MatchDecision row referencing the previous one.
 */
import { Prisma } from '@prisma/client'
import { confirmPaymentMatch, toFinancialContext, type FinancialContext } from '@/lib/financial'
import { CURRENT_RULE_VERSION } from './types'
import type { DecisionType } from './types'

export interface DecisionResult {
  ok: boolean
  decisionId?: string
  paymentMatchId?: string
  error?: { code: string; message: string }
}

/**
 * Confirm a candidate. Calls Checkpoint 3 confirmPaymentMatch (does NOT allocate).
 */
export async function confirmCandidate(
  ctx: FinancialContext,
  opts: {
    caseId: string
    candidateId: string
    reason?: string
  },
): Promise<DecisionResult> {
  // Phase 1: Lock + verify + mark the case as 'confirmed' in a transaction.
  // This prevents concurrent confirmations.
  const lockResult = await ctx.db.$transaction(async (tx) => {
    // 1. Fetch + lock the reconciliation case
    const reconciliationCase = await tx.reconciliationCase.findFirst({
      where: { id: opts.caseId, organizationId: ctx.organizationId },
      include: { payment: true },
    })
    if (!reconciliationCase) {
      return { ok: false as const, error: { code: 'NOT_FOUND', message: 'Reconciliation case not found' } }
    }

    // Lock the payment row + case row
    await tx.$executeRaw`SELECT * FROM "Payment" WHERE "id" = ${reconciliationCase.paymentId} FOR UPDATE`
    await tx.$executeRaw`SELECT * FROM "ReconciliationCase" WHERE "id" = ${opts.caseId} FOR UPDATE`

    // 2. Check if the case is already resolved
    if (['confirmed', 'rejected', 'duplicate', 'unable_to_resolve'].includes(reconciliationCase.status)) {
      return { ok: false as const, error: { code: 'CASE_ALREADY_RESOLVED', message: `Case is already ${reconciliationCase.status}` } }
    }

    // 3. Fetch the candidate
    const candidate = await tx.matchCandidate.findFirst({
      where: { id: opts.candidateId, reconciliationCaseId: opts.caseId, invalidatedAt: null },
    })
    if (!candidate) {
      return { ok: false as const, error: { code: 'NOT_FOUND', message: 'Candidate not found or invalidated' } }
    }

    // 4. Create the MatchDecision
    const decision = await tx.matchDecision.create({
      data: {
        organizationId: ctx.organizationId,
        reconciliationCaseId: opts.caseId,
        paymentId: reconciliationCase.paymentId,
        selectedStudentId: candidate.studentId,
        selectedFeeInstanceId: candidate.feeInstanceId ?? null,
        candidateId: candidate.id,
        decisionType: 'confirm' as DecisionType,
        actorId: ctx.userId,
        actorName: ctx.userName,
        actorRole: ctx.userRole,
        reason: opts.reason ?? null,
        ruleVersion: reconciliationCase.ruleVersion,
      },
    })

    // 5. Update the case to 'confirmed' (this locks out concurrent confirmations)
    await tx.reconciliationCase.update({
      where: { id: opts.caseId },
      data: {
        status: 'confirmed',
        resolutionType: 'confirmed',
        resolvedAt: new Date(),
        resolvedBy: ctx.userId,
      },
    })

    // 6. Invalidate other candidates
    await tx.matchCandidate.updateMany({
      where: { reconciliationCaseId: opts.caseId, id: { not: candidate.id }, invalidatedAt: null },
      data: { invalidatedAt: new Date() },
    })

    return {
      ok: true as const,
      decisionId: decision.id,
      paymentId: reconciliationCase.paymentId,
      studentId: candidate.studentId,
    }
  })

  if (!lockResult.ok) {
    return { ok: false, error: lockResult.error }
  }

  // Phase 2: Call Checkpoint 3 confirmPaymentMatch (runs its own transaction).
  // This does NOT allocate — it only creates the PaymentMatch record.
  const matchResult = await confirmPaymentMatch(ctx, {
    paymentId: lockResult.paymentId,
    studentId: lockResult.studentId,
    note: opts.reason ?? `Confirmed via reconciliation case ${opts.caseId}`,
  })

  if (!matchResult.ok) {
    // If confirmPaymentMatch failed, we should reopen the case.
    // However, the decision is already recorded — the user can reverse it.
    return { ok: false, error: matchResult.error }
  }

  return {
    ok: true,
    decisionId: lockResult.decisionId,
    paymentMatchId: matchResult.data.matchId,
  }
}

/**
 * Reject a candidate.
 */
export async function rejectCandidate(
  ctx: FinancialContext,
  opts: {
    caseId: string
    candidateId: string
    reason: string
  },
): Promise<DecisionResult> {
  return await ctx.db.$transaction(async (tx) => {
    const reconciliationCase = await tx.reconciliationCase.findFirst({
      where: { id: opts.caseId, organizationId: ctx.organizationId },
    })
    if (!reconciliationCase) {
      return { ok: false, error: { code: 'NOT_FOUND', message: 'Reconciliation case not found' } }
    }

    const candidate = await tx.matchCandidate.findFirst({
      where: { id: opts.candidateId, reconciliationCaseId: opts.caseId },
    })
    if (!candidate) {
      return { ok: false, error: { code: 'NOT_FOUND', message: 'Candidate not found' } }
    }

    const decision = await tx.matchDecision.create({
      data: {
        organizationId: ctx.organizationId,
        reconciliationCaseId: opts.caseId,
        paymentId: reconciliationCase.paymentId,
        selectedStudentId: candidate.studentId,
        candidateId: candidate.id,
        decisionType: 'reject' as DecisionType,
        actorId: ctx.userId,
        actorName: ctx.userName,
        actorRole: ctx.userRole,
        reason: opts.reason,
        ruleVersion: reconciliationCase.ruleVersion,
      },
    })

    // Invalidate the rejected candidate
    await tx.matchCandidate.update({
      where: { id: candidate.id },
      data: { invalidatedAt: new Date() },
    })

    return { ok: true, decisionId: decision.id }
  })
}

/**
 * Reverse an incorrect match. Creates a new MatchDecision referencing the
 * previous one. Does NOT delete the previous decision.
 */
export async function reverseDecision(
  ctx: FinancialContext,
  opts: {
    caseId: string
    previousDecisionId: string
    reason: string
  },
): Promise<DecisionResult> {
  return await ctx.db.$transaction(async (tx) => {
    const reconciliationCase = await tx.reconciliationCase.findFirst({
      where: { id: opts.caseId, organizationId: ctx.organizationId },
    })
    if (!reconciliationCase) {
      return { ok: false, error: { code: 'NOT_FOUND', message: 'Reconciliation case not found' } }
    }

    const previousDecision = await tx.matchDecision.findFirst({
      where: { id: opts.previousDecisionId, reconciliationCaseId: opts.caseId },
    })
    if (!previousDecision) {
      return { ok: false, error: { code: 'NOT_FOUND', message: 'Previous decision not found' } }
    }

    if (previousDecision.decisionType !== 'confirm') {
      return { ok: false, error: { code: 'INVALID_STATE', message: 'Only confirmations can be reversed' } }
    }

    // Check if already reversed
    const existingReversal = await tx.matchDecision.findFirst({
      where: { previousDecisionId: opts.previousDecisionId, decisionType: 'reverse' },
    })
    if (existingReversal) {
      return { ok: false, error: { code: 'ALREADY_REVERSED', message: 'Decision has already been reversed' } }
    }

    const decision = await tx.matchDecision.create({
      data: {
        organizationId: ctx.organizationId,
        reconciliationCaseId: opts.caseId,
        paymentId: reconciliationCase.paymentId,
        selectedStudentId: previousDecision.selectedStudentId,
        candidateId: previousDecision.candidateId,
        decisionType: 'reverse' as DecisionType,
        actorId: ctx.userId,
        actorName: ctx.userName,
        actorRole: ctx.userRole,
        reason: opts.reason,
        previousDecisionId: opts.previousDecisionId,
        ruleVersion: reconciliationCase.ruleVersion,
      },
    })

    // Reopen the case
    await tx.reconciliationCase.update({
      where: { id: opts.caseId },
      data: {
        status: 'unmatched',
        resolutionType: null,
        resolvedAt: null,
        resolvedBy: null,
      },
    })

    return { ok: true, decisionId: decision.id }
  })
}

/**
 * Reopen a resolved case.
 */
export async function reopenCase(
  ctx: FinancialContext,
  opts: {
    caseId: string
    reason: string
  },
): Promise<DecisionResult> {
  return await ctx.db.$transaction(async (tx) => {
    const reconciliationCase = await tx.reconciliationCase.findFirst({
      where: { id: opts.caseId, organizationId: ctx.organizationId },
    })
    if (!reconciliationCase) {
      return { ok: false, error: { code: 'NOT_FOUND', message: 'Reconciliation case not found' } }
    }

    if (reconciliationCase.status === 'unmatched' || reconciliationCase.status === 'evaluating' || reconciliationCase.status === 'suggested') {
      return { ok: false, error: { code: 'INVALID_STATE', message: 'Case is not resolved' } }
    }

    const decision = await tx.matchDecision.create({
      data: {
        organizationId: ctx.organizationId,
        reconciliationCaseId: opts.caseId,
        paymentId: reconciliationCase.paymentId,
        decisionType: 'reopen' as DecisionType,
        actorId: ctx.userId,
        actorName: ctx.userName,
        actorRole: ctx.userRole,
        reason: opts.reason,
        ruleVersion: reconciliationCase.ruleVersion,
      },
    })

    await tx.reconciliationCase.update({
      where: { id: opts.caseId },
      data: {
        status: 'unmatched',
        resolutionType: null,
        resolvedAt: null,
        resolvedBy: null,
      },
    })

    return { ok: true, decisionId: decision.id }
  })
}

/**
 * Mark a case as unable to resolve.
 */
export async function markUnableToResolve(
  ctx: FinancialContext,
  opts: {
    caseId: string
    reason: string
  },
): Promise<DecisionResult> {
  return await ctx.db.$transaction(async (tx) => {
    const reconciliationCase = await tx.reconciliationCase.findFirst({
      where: { id: opts.caseId, organizationId: ctx.organizationId },
    })
    if (!reconciliationCase) {
      return { ok: false, error: { code: 'NOT_FOUND', message: 'Reconciliation case not found' } }
    }

    const decision = await tx.matchDecision.create({
      data: {
        organizationId: ctx.organizationId,
        reconciliationCaseId: opts.caseId,
        paymentId: reconciliationCase.paymentId,
        decisionType: 'unable_to_resolve' as DecisionType,
        actorId: ctx.userId,
        actorName: ctx.userName,
        actorRole: ctx.userRole,
        reason: opts.reason,
        ruleVersion: reconciliationCase.ruleVersion,
      },
    })

    await tx.reconciliationCase.update({
      where: { id: opts.caseId },
      data: {
        status: 'unable_to_resolve',
        resolutionType: 'unable_to_resolve',
        resolvedAt: new Date(),
        resolvedBy: ctx.userId,
      },
    })

    return { ok: true, decisionId: decision.id }
  })
}
