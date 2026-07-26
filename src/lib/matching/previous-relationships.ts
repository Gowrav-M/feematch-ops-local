/**
 * FeeMatch Ops — Previous Payer Relationships (Checkpoint 4B hardening).
 *
 * Derives historical payer-to-student relationships from confirmed
 * MatchDecision history. These are medium-strength signals that boost a
 * candidate's score when the payer has been previously confirmed for the
 * same student.
 *
 * Rules implemented:
 *   - PREVIOUS_CONFIRMED_PAYER_RELATIONSHIP: payer phone was previously
 *     confirmed for this student
 *   - PAYER_NAME_PRIOR_CONFIRMED: normalized payer name was previously
 *     confirmed for this student
 *   - PRIOR_CONFIRMED_PHONE: payer phone matches a prior confirmed
 *     payment's phone for this student (redundant with #1 but checked
 *     separately for evidence clarity)
 *   - PRIOR_CONFIRMED_UPI_HANDLE: UPI handle in payment description was
 *     previously confirmed for this student
 *   - PRIOR_CONFIRMED_SOURCE_ACCOUNT: payment source account was previously
 *     used for this student
 *
 * Requirements:
 *   - derive only from active confirmed MatchDecision history
 *   - organization scoped
 *   - stop contributing after the originating decision is reversed
 *   - never independently produce verified confidence
 *   - store explainable evidence
 */
import type { PrismaClient } from '@prisma/client'
import type { MatchEvidence, PaymentForMatching, StudentForMatching, RuleWeights } from './types'
import { normalizePhoneForComparison, normalizePayerName, extractUpiHandle } from './normalization'

/**
 * Fetch prior confirmed payments for a student, excluding reversed decisions.
 *
 * Returns an array of prior payment records that were confirmed for this
 * student via a MatchDecision that has NOT been reversed.
 */
export async function fetchPriorConfirmedPayments(
  dbClient: PrismaClient,
  organizationId: string,
  studentId: string,
): Promise<Array<{
  paymentId: string
  payerName: string | null
  payerPhone: string | null
  utr: string | null
  reference: string | null
  sourceId: string | null
  notes: string | null
  confirmedAt: Date
}>> {
  // Find all confirmed MatchDecisions for this student that have NOT been reversed
  const decisions = await dbClient.matchDecision.findMany({
    where: {
      organizationId,
      selectedStudentId: studentId,
      decisionType: 'confirm',
    },
    select: {
      id: true,
      paymentId: true,
      createdAt: true,
      previousDecisionId: true,
    },
  })

  // Filter out reversed decisions — find all decisions that have been reversed
  const reversedDecisionIds = new Set(
    (await dbClient.matchDecision.findMany({
      where: {
        organizationId,
        selectedStudentId: studentId,
        decisionType: 'reverse',
        previousDecisionId: { not: null },
      },
      select: { previousDecisionId: true },
    })).map(d => d.previousDecisionId).filter((id): id is string => id !== null)
  )

  // A decision is active if it's a confirm AND has NOT been reversed
  const activeDecisions = decisions.filter(d => !reversedDecisionIds.has(d.id))

  if (activeDecisions.length === 0) return []

  // Fetch the payment details for each active confirmed decision
  const paymentIds = activeDecisions.map(d => d.paymentId)
  const payments = await dbClient.payment.findMany({
    where: { id: { in: paymentIds }, organizationId },
    select: {
      id: true,
      payerName: true,
      payerPhone: true,
      utr: true,
      reference: true,
      sourceId: true,
      notes: true,
      paidAt: true,
    },
  })

  return payments.map(p => ({
    paymentId: p.id,
    payerName: p.payerName,
    payerPhone: p.payerPhone,
    utr: p.utr,
    reference: p.reference,
    sourceId: p.sourceId,
    notes: p.notes,
    confirmedAt: p.paidAt,
  }))
}

/**
 * Check if the current payment's payer phone was previously confirmed for
 * this student.
 */
export function checkPreviousPhoneRelationship(
  payment: PaymentForMatching,
  priorPayments: Array<{ payerPhone: string | null }>,
  weights: RuleWeights,
): MatchEvidence | null {
  if (!payment.payerPhone) return null
  const normalizedPayer = normalizePhoneForComparison(payment.payerPhone)
  if (!normalizedPayer) return null

  for (const prior of priorPayments) {
    if (!prior.payerPhone) continue
    const normalizedPrior = normalizePhoneForComparison(prior.payerPhone)
    if (normalizedPrior === normalizedPayer) {
      return {
        ruleName: 'PREVIOUS_CONFIRMED_PAYER_RELATIONSHIP',
        signalCategory: 'strong',
        weight: weights.PREVIOUS_CONFIRMED_PAYER_RELATIONSHIP,
        matchedSourceValue: payment.payerPhone,
        studentValue: prior.payerPhone,
        positive: true,
        explanation: `Payer phone was previously confirmed for this student.`,
      }
    }
  }
  return null
}

/**
 * Check if the current payment's payer name was previously confirmed for
 * this student.
 */
export function checkPreviousNameRelationship(
  payment: PaymentForMatching,
  priorPayments: Array<{ payerName: string | null }>,
  weights: RuleWeights,
): MatchEvidence | null {
  if (!payment.payerName) return null
  const normalizedPayer = normalizePayerName(payment.payerName)
  if (!normalizedPayer) return null

  for (const prior of priorPayments) {
    if (!prior.payerName) continue
    const normalizedPrior = normalizePayerName(prior.payerName)
    if (normalizedPrior === normalizedPayer) {
      return {
        ruleName: 'PAYER_NAME_PRIOR_CONFIRMED',
        signalCategory: 'medium',
        weight: weights.PAYER_NAME_PRIOR_CONFIRMED,
        matchedSourceValue: payment.payerName,
        studentValue: prior.payerName,
        positive: true,
        explanation: `Payer name was previously confirmed for this student.`,
      }
    }
  }
  return null
}

/**
 * Check if the current payment's UPI handle (extracted from description/
 * reference) was previously confirmed for this student.
 */
export function checkPreviousUpiHandleRelationship(
  payment: PaymentForMatching,
  priorPayments: Array<{ utr: string | null; reference: string | null; notes: string | null }>,
  weights: RuleWeights,
): MatchEvidence | null {
  const currentHandle = extractUpiHandle(
    [payment.description, payment.reference, payment.utr].filter(Boolean).join(' ')
  )
  if (!currentHandle) return null

  for (const prior of priorPayments) {
    const priorHandle = extractUpiHandle(
      [prior.notes, prior.reference, prior.utr].filter(Boolean).join(' ')
    )
    if (priorHandle && priorHandle === currentHandle) {
      return {
        ruleName: 'PRIOR_CONFIRMED_UPI_HANDLE',
        signalCategory: 'medium',
        weight: weights.PAYER_NAME_PRIOR_CONFIRMED, // reuse the weight
        matchedSourceValue: currentHandle,
        studentValue: priorHandle,
        positive: true,
        explanation: `UPI handle "${currentHandle}" was previously confirmed for this student.`,
      }
    }
  }
  return null
}

/**
 * Check if the current payment's source account was previously used for
 * this student.
 */
export function checkPreviousSourceAccountRelationship(
  payment: PaymentForMatching,
  priorPayments: Array<{ sourceId: string | null }>,
  weights: RuleWeights,
): MatchEvidence | null {
  if (!payment.sourceId) return null

  for (const prior of priorPayments) {
    if (prior.sourceId && prior.sourceId === payment.sourceId) {
      return {
        ruleName: 'PRIOR_CONFIRMED_SOURCE_ACCOUNT',
        signalCategory: 'medium',
        weight: weights.BRANCH_SOURCE_CONSISTENCY, // reuse the weight
        matchedSourceValue: payment.sourceId,
        studentValue: prior.sourceId,
        positive: true,
        explanation: `Payment source was previously used for this student.`,
      }
    }
  }
  return null
}
