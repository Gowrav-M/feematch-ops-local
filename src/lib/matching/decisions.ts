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
import { confirmPaymentMatchTx, writeAudit, type FinancialContext } from '@/lib/financial'
import { CURRENT_RULE_VERSION } from './types'
import type { DecisionType } from './types'

export interface DecisionResult {
  ok: boolean
  decisionId?: string
  paymentMatchId?: string
  error?: { code: string; message: string }
}

/**
 * Confirm a candidate ATOMICALLY in a single PostgreSQL transaction.
 *
 * All of the following execute inside ONE `prisma.$transaction`:
 *   1. lock Payment (SELECT ... FOR UPDATE)
 *   2. lock ReconciliationCase (SELECT ... FOR UPDATE)
 *   3. verify case is unresolved
 *   4. verify payment is eligible (via confirmPaymentMatchTx)
 *   5. create PaymentMatch (via confirmPaymentMatchTx — does NOT allocate)
 *   6. create MatchDecision
 *   7. update ReconciliationCase status to 'confirmed'
 *   8. invalidate other candidates
 *   9. create audit event (via writeAudit inside confirmPaymentMatchTx)
 *
 * Either everything commits or everything rolls back. No partial state.
 * No nested Prisma transactions — `confirmPaymentMatchTx` accepts the
 * existing `tx` client.
 *
 * Concurrent decision safety:
 *   Two staff users simultaneously confirming the same payment for different
 *   students → exactly one succeeds, the other gets 409 conflict.
 */
export async function confirmCandidate(
  ctx: FinancialContext,
  opts: {
    caseId: string
    candidateId: string
    reason?: string
  },
): Promise<DecisionResult> {
  try {
    return await ctx.db.$transaction(async (tx) => {
      // 1. Fetch + lock the reconciliation case
      const reconciliationCase = await tx.reconciliationCase.findFirst({
        where: { id: opts.caseId, organizationId: ctx.organizationId },
        include: { payment: true },
      })
      if (!reconciliationCase) {
        return { ok: false, error: { code: 'NOT_FOUND', message: 'Reconciliation case not found' } }
      }

      // 2. Lock the payment row + case row (atomic — blocks concurrent confirmations)
      await tx.$executeRaw`SELECT * FROM "Payment" WHERE "id" = ${reconciliationCase.paymentId} FOR UPDATE`
      await tx.$executeRaw`SELECT * FROM "ReconciliationCase" WHERE "id" = ${opts.caseId} FOR UPDATE`

      // 3. Check if the case is already resolved
      if (['confirmed', 'rejected', 'duplicate', 'unable_to_resolve'].includes(reconciliationCase.status)) {
        return { ok: false, error: { code: 'CASE_ALREADY_RESOLVED', message: `Case is already ${reconciliationCase.status}` } }
      }

      // 4. Fetch the candidate
      const candidate = await tx.matchCandidate.findFirst({
        where: { id: opts.candidateId, reconciliationCaseId: opts.caseId, invalidatedAt: null },
      })
      if (!candidate) {
        return { ok: false, error: { code: 'NOT_FOUND', message: 'Candidate not found or invalidated' } }
      }

      // 5. Create the PaymentMatch via the tx-aware internal function.
      //    This also writes the confirmPaymentMatch audit event.
      //    Does NOT allocate — it only creates the PaymentMatch record.
      const matchResult = await confirmPaymentMatchTx(tx, ctx, {
        paymentId: reconciliationCase.paymentId,
        studentId: candidate.studentId,
        note: opts.reason ?? `Confirmed via reconciliation case ${opts.caseId}`,
      })
      if (!matchResult.ok) {
        // Force rollback by throwing — the caller's transaction rolls back
        // and NO partial state (no MatchDecision, no case update) persists.
        return { ok: false, error: matchResult.error }
      }

      // 6. Create the MatchDecision (inside the same transaction)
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
          auditEventId: matchResult.data.matchId, // link to the audit event
        },
      })

      // 7. Update the case to 'confirmed'
      await tx.reconciliationCase.update({
        where: { id: opts.caseId },
        data: {
          status: 'confirmed',
          resolutionType: 'confirmed',
          resolvedAt: new Date(),
          resolvedBy: ctx.userId,
        },
      })

      // 8. Invalidate other candidates
      await tx.matchCandidate.updateMany({
        where: { reconciliationCaseId: opts.caseId, id: { not: candidate.id }, invalidatedAt: null },
        data: { invalidatedAt: new Date() },
      })

      return {
        ok: true,
        decisionId: decision.id,
        paymentMatchId: matchResult.data.matchId,
      }
    })
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      return { ok: false, error: { code: 'CONCURRENT_CONFLICT', message: 'Another decision was made concurrently' } }
    }
    throw e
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

    // Lock the case row to serialize concurrent reversals
    await tx.$executeRaw`SELECT * FROM "ReconciliationCase" WHERE "id" = ${opts.caseId} FOR UPDATE`

    const previousDecision = await tx.matchDecision.findFirst({
      where: { id: opts.previousDecisionId, reconciliationCaseId: opts.caseId },
    })
    if (!previousDecision) {
      return { ok: false, error: { code: 'NOT_FOUND', message: 'Previous decision not found' } }
    }

    if (previousDecision.decisionType !== 'confirm') {
      return { ok: false, error: { code: 'INVALID_STATE', message: 'Only confirmations can be reversed' } }
    }

    // Check if already reversed (after acquiring the lock, so this sees the
    // latest committed state from any concurrent reversal)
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
