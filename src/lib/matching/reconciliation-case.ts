/**
 * FeeMatch Ops — Reconciliation Case (Checkpoint 4B).
 *
 * Orchestrates candidate generation and persistence for a reconciliation case.
 *
 * - generateCandidatesForCase: creates/updates a ReconciliationCase, generates
 *   candidates, persists them with evidence, updates case status.
 * - regenerateCandidatesForCase: invalidates old candidates, generates new ones.
 *
 * Idempotency: re-running the same rule version against the same data produces
 * the same candidates. Stale candidates are invalidated (invalidatedAt set)
 * before a new set is generated.
 *
 * When student or payment data changes:
 *   - old candidates are invalidated
 *   - new candidates are generated
 *   - old evidence is preserved for audit history
 */
import type { PrismaClient } from '@prisma/client'
import { db as defaultDb } from '@/lib/db'
import { generateCandidatesForPayment } from './candidate-generator'
import { rankCandidates } from './candidate-ranker'
import { CURRENT_RULE_VERSION } from './types'
import type { MatchCandidate } from './types'

export interface GenerateResult {
  caseId: string
  candidates: MatchCandidate[]
  status: string
  ruleVersion: string
}

/**
 * Generate (or regenerate) candidates for a payment's reconciliation case.
 * Creates the ReconciliationCase if it doesn't exist.
 */
export async function generateCandidatesForCase(
  paymentId: string,
  organizationId: string,
  ruleVersion: string = CURRENT_RULE_VERSION,
  dbClient: PrismaClient = defaultDb,
): Promise<GenerateResult | null> {
  // Verify the payment belongs to the org
  const payment = await dbClient.payment.findFirst({
    where: { id: paymentId, organizationId },
  })
  if (!payment) return null

  // Find or create the ReconciliationCase
  let reconciliationCase = await dbClient.reconciliationCase.findFirst({
    where: { paymentId, organizationId },
  })
  if (!reconciliationCase) {
    reconciliationCase = await dbClient.reconciliationCase.create({
      data: {
        organizationId,
        paymentId,
        status: 'evaluating',
        ruleVersion,
      },
    })
  }

  // Invalidate old candidates (preserve for audit)
  await dbClient.matchCandidate.updateMany({
    where: { reconciliationCaseId: reconciliationCase.id, invalidatedAt: null },
    data: { invalidatedAt: new Date() },
  })

  // Generate new candidates
  const candidates = await generateCandidatesForPayment(paymentId, organizationId, ruleVersion, false, dbClient)
  const ranked = rankCandidates(candidates)

  // Persist candidates + evidence
  for (const candidate of ranked) {
    const dbCandidate = await dbClient.matchCandidate.create({
      data: {
        organizationId,
        reconciliationCaseId: reconciliationCase.id,
        paymentId,
        studentId: candidate.studentId,
        feeInstanceId: candidate.feeInstanceSuggestion?.feeInstanceId || null,
        totalScore: candidate.totalScore,
        confidenceBand: candidate.confidenceBand,
        rank: candidate.rank,
        ruleVersion,
        requiresReview: candidate.requiresReview,
      },
    })

    // Persist evidence
    for (const evidence of candidate.evidence) {
      await dbClient.matchEvidence.create({
        data: {
          organizationId,
          candidateId: dbCandidate.id,
          ruleName: evidence.ruleName,
          signalCategory: evidence.signalCategory,
          weight: evidence.weight,
          matchedSourceValue: evidence.matchedSourceValue,
          studentValue: evidence.studentValue,
          positive: evidence.positive,
          explanation: evidence.explanation,
        },
      })
    }

    // Update batch/branch names for the candidate (for display)
    const student = await dbClient.student.findUnique({
      where: { id: candidate.studentId },
      include: { batch: true, branch: true },
    })
    candidate.batchName = student?.batch?.name ?? null
    candidate.branchName = student?.branch?.name ?? null
  }

  // Update case status — but do NOT overwrite a resolved case (confirmed,
  // rejected, duplicate, unable_to_resolve). Regeneration on a resolved case
  // only refreshes candidates for audit; the case status stays resolved.
  const resolvedStatuses = ['confirmed', 'rejected', 'duplicate', 'unable_to_resolve']
  if (resolvedStatuses.includes(reconciliationCase.status)) {
    // Case is already resolved — update candidates only, do NOT change status
    const topCandidate = ranked.length > 0
      ? await dbClient.matchCandidate.findFirst({
          where: { reconciliationCaseId: reconciliationCase.id, rank: 1, invalidatedAt: null },
          select: { id: true },
        })
      : null
    await dbClient.reconciliationCase.update({
      where: { id: reconciliationCase.id },
      data: {
        currentCandidateId: topCandidate?.id ?? null,
        ruleVersion,
      },
    })
  } else {
    let newStatus = 'unmatched'
    if (ranked.length > 0) {
      const top = ranked[0]
      if (top.requiresReview) {
        newStatus = 'review_required'
      } else {
        newStatus = 'suggested'
      }
    }
    const topCandidate = ranked.length > 0
      ? await dbClient.matchCandidate.findFirst({
          where: { reconciliationCaseId: reconciliationCase.id, rank: 1, invalidatedAt: null },
          select: { id: true },
        })
      : null
    await dbClient.reconciliationCase.update({
      where: { id: reconciliationCase.id },
      data: {
        status: newStatus,
        currentCandidateId: topCandidate?.id ?? null,
        ruleVersion,
      },
    })
  }

  // Determine the status to return (may be unchanged if resolved)
  const finalCase = await dbClient.reconciliationCase.findUnique({
    where: { id: reconciliationCase.id },
    select: { status: true },
  })

  return {
    caseId: reconciliationCase.id,
    candidates: ranked,
    status: finalCase?.status ?? 'unmatched',
    ruleVersion,
  }
}

/**
 * Regenerate candidates for a case (alias for generateCandidatesForCase).
 * Invalidates old candidates and generates new ones.
 */
export async function regenerateCandidatesForCase(
  caseId: string,
  organizationId: string,
  ruleVersion: string = CURRENT_RULE_VERSION,
  dbClient: PrismaClient = defaultDb,
): Promise<GenerateResult | null> {
  const reconciliationCase = await dbClient.reconciliationCase.findFirst({
    where: { id: caseId, organizationId },
  })
  if (!reconciliationCase) return null
  return generateCandidatesForCase(reconciliationCase.paymentId, organizationId, ruleVersion, dbClient)
}
