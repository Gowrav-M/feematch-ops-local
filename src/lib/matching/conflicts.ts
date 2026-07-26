/**
 * FeeMatch Ops — Conflict Detection (Checkpoint 4B).
 *
 * Detects conflicting evidence that should lower a candidate's confidence
 * or mark it for manual review.
 *
 * Conflicts include:
 *   - phone belongs to another student
 *   - student belongs to a different organisation (cross-tenant)
 *   - payment amount conflicts with all open fees
 *   - payer was previously confirmed for another active student
 *   - multiple students have equally strong evidence
 *   - candidate student is inactive
 *   - fee instance is already settled
 *   - payment is duplicate, refunded, reversed, or rolled back
 */
import type { MatchEvidence, PaymentForMatching, StudentForMatching, RuleWeights } from './types'
import { normalizePhoneForComparison } from './normalization'

/**
 * Detect the "multiple students equally strong" conflict.
 * Returns a MatchEvidence contribution if multiple candidates have the same
 * top score.
 */
export function detectMultipleStudentsEquallyStrong(
  topCandidates: { studentId: string; totalScore: number }[],
  weights: RuleWeights,
): MatchEvidence | null {
  if (topCandidates.length < 2) return null
  const topScore = topCandidates[0].totalScore
  const ties = topCandidates.filter(c => c.totalScore === topScore)
  if (ties.length > 1) {
    return {
      ruleName: 'MULTIPLE_STUDENTS_EQUALLY_STRONG',
      signalCategory: 'negative',
      weight: weights.MULTIPLE_STUDENTS_EQUALLY_STRONG,
      matchedSourceValue: null,
      studentValue: null,
      positive: false,
      explanation: `${ties.length} students have equally strong evidence — manual review required.`,
    }
  }
  return null
}

/**
 * Detect the "amount conflicts with all open fees" conflict.
 * Returns a MatchEvidence contribution if the payment amount doesn't match
 * any open fee instance for the student.
 */
export function detectAmountConflictsAllOpenFees(
  payment: PaymentForMatching,
  student: StudentForMatching,
  weights: RuleWeights,
): MatchEvidence | null {
  const paymentAmount = toNumber(payment.amount)
  if (paymentAmount <= 0) return null
  const openFees = student.feeInstances.filter(fi => ['due', 'partial', 'overdue'].includes(fi.status))
  if (openFees.length === 0) return null // no open fees is a different signal

  const matchingFees = openFees.filter(fi => {
    const outstanding = toNumber(fi.amount) - toNumber(fi.paidAmount) - toNumber(fi.discount) - toNumber(fi.scholarship) - toNumber(fi.waiver)
    return outstanding === paymentAmount
  })

  if (matchingFees.length === 0) {
    return {
      ruleName: 'AMOUNT_CONFLICTS_ALL_OPEN_FEES',
      signalCategory: 'negative',
      weight: weights.AMOUNT_CONFLICTS_ALL_OPEN_FEES,
      matchedSourceValue: String(paymentAmount),
      studentValue: openFees.map(fi => fi.description).join(', '),
      positive: false,
      explanation: `Payment amount does not match any open fee instance for this student.`,
    }
  }
  return null
}

/**
 * Detect the "fee instance already settled" conflict.
 */
export function detectFeeInstanceAlreadySettled(
  student: StudentForMatching,
  weights: RuleWeights,
): MatchEvidence | null {
  const settledFees = student.feeInstances.filter(fi => fi.status === 'paid' || fi.status === 'waived' || fi.status === 'refunded')
  if (settledFees.length > 0 && student.feeInstances.every(fi => fi.status === 'paid' || fi.status === 'waived' || fi.status === 'refunded')) {
    return {
      ruleName: 'FEE_INSTANCE_ALREADY_SETTLED',
      signalCategory: 'negative',
      weight: weights.FEE_INSTANCE_ALREADY_SETTLED,
      matchedSourceValue: null,
      studentValue: settledFees.map(fi => fi.description).join(', '),
      positive: false,
      explanation: `All fee instances for this student are already settled.`,
    }
  }
  return null
}

/**
 * Detect the "payment duplicate/refunded/reversed" conflict.
 */
export function detectPaymentInvalidState(
  payment: PaymentForMatching,
  weights: RuleWeights,
): MatchEvidence | null {
  const invalidStatuses = ['duplicate', 'refund', 'rolled_back']
  if (invalidStatuses.includes(payment.status)) {
    return {
      ruleName: 'PAYMENT_DUPLICATE_REFUNDED_REVERSED',
      signalCategory: 'negative',
      weight: weights.PAYMENT_DUPLICATE_REFUNDED_REVERSED,
      matchedSourceValue: payment.status,
      studentValue: null,
      positive: false,
      explanation: `Payment is ${payment.status} — not eligible for matching.`,
    }
  }
  return null
}

function toNumber(v: unknown): number {
  if (typeof v === 'number') return v
  if (typeof v === 'string') return Number(v) || 0
  if (v && typeof v === 'object' && 'toString' in v) return Number((v as { toString: () => string }).toString())
  return 0
}
