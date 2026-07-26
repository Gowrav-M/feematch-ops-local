/**
 * FeeMatch Ops — Matching Rules (Checkpoint 4B).
 *
 * Defines the deterministic matching rules. Each rule checks a specific
 * signal and, if matched, produces a MatchEvidence contribution.
 *
 * Rules are categorized by signal strength:
 *   - strong: individually sufficient for 'high' confidence
 *   - medium: contribute to score, not sufficient alone
 *   - weak: small contributions, require multiple signals
 *   - negative: subtract from score (conflicting evidence)
 *
 * Rules NEVER produce an automatic confirmation. They only produce evidence
 * that contributes to the candidate's score and confidence band.
 *
 * Amount alone must never produce a high-confidence match.
 * Name similarity alone must never produce automatic confirmation.
 */
import type { Decimal } from '@prisma/client/runtime/library'
import type { MatchEvidence, PaymentForMatching, StudentForMatching, RuleWeights } from './types'
import {
  normalizePhoneForComparison,
  normalizePayerName,
  normalizeStudentCode,
  extractStudentCodeFromDescription,
  extractUpiHandle,
  tokenizeDescription,
  nameTokenOverlap,
} from './normalization'

// ─── Strong signals ───

/**
 * EXACT_STUDENT_CODE_IN_DESCRIPTION
 * The payment description or reference contains the student's exact code.
 */
export function ruleExactStudentCodeInDescription(
  payment: PaymentForMatching,
  student: StudentForMatching,
  weights: RuleWeights,
): MatchEvidence | null {
  const code = student.studentCode
  if (!code) return null
  const haystacks = [
    payment.description,
    payment.reference,
    payment.utr,
  ].filter(Boolean) as string[]
  for (const haystack of haystacks) {
    if (haystack.toUpperCase().includes(code.toUpperCase())) {
      return {
        ruleName: 'EXACT_STUDENT_CODE_IN_DESCRIPTION',
        signalCategory: 'strong',
        weight: weights.EXACT_STUDENT_CODE_IN_DESCRIPTION,
        matchedSourceValue: haystack,
        studentValue: code,
        positive: true,
        explanation: `Payment description contains the student's exact code "${code}".`,
      }
    }
  }
  return null
}

/**
 * EXACT_REGISTERED_PHONE
 * The payer phone exactly matches the student's primary registered phone.
 */
export function ruleExactRegisteredPhone(
  payment: PaymentForMatching,
  student: StudentForMatching,
  weights: RuleWeights,
): MatchEvidence | null {
  if (!payment.payerPhone) return null
  const normalizedPayer = normalizePhoneForComparison(payment.payerPhone)
  if (!normalizedPayer) return null
  for (const contact of student.contacts) {
    if (contact.relation === 'self' || contact.isPrimary) {
      const normalizedStudent = normalizePhoneForComparison(contact.phone)
      if (normalizedStudent === normalizedPayer) {
        return {
          ruleName: 'EXACT_REGISTERED_PHONE',
          signalCategory: 'strong',
          weight: weights.EXACT_REGISTERED_PHONE,
          matchedSourceValue: payment.payerPhone,
          studentValue: contact.phone,
          positive: true,
          explanation: `Registered phone exactly matches the payer phone.`,
        }
      }
    }
  }
  return null
}

/**
 * EXACT_GUARDIAN_PHONE
 * The payer phone exactly matches a guardian/parent phone.
 */
export function ruleExactGuardianPhone(
  payment: PaymentForMatching,
  student: StudentForMatching,
  weights: RuleWeights,
): MatchEvidence | null {
  if (!payment.payerPhone) return null
  const normalizedPayer = normalizePhoneForComparison(payment.payerPhone)
  if (!normalizedPayer) return null
  for (const contact of student.contacts) {
    if (contact.relation === 'parent' || contact.relation === 'guardian') {
      const normalizedStudent = normalizePhoneForComparison(contact.phone)
      if (normalizedStudent === normalizedPayer) {
        return {
          ruleName: 'EXACT_GUARDIAN_PHONE',
          signalCategory: 'strong',
          weight: weights.EXACT_GUARDIAN_PHONE,
          matchedSourceValue: payment.payerPhone,
          studentValue: contact.phone,
          positive: true,
          explanation: `Guardian/parent phone exactly matches the payer phone.`,
        }
      }
    }
  }
  return null
}

/**
 * EXACT_VERIFIED_PAYER_IDENTIFIER
 * The payer name or phone matches a verified payer alias for the student.
 */
export function ruleExactVerifiedPayerIdentifier(
  payment: PaymentForMatching,
  student: StudentForMatching,
  weights: RuleWeights,
): MatchEvidence | null {
  for (const alias of student.aliases) {
    if (payment.payerPhone && normalizePhoneForComparison(payment.payerPhone) === normalizePhoneForComparison(alias.aliasPhone)) {
      return {
        ruleName: 'EXACT_VERIFIED_PAYER_IDENTIFIER',
        signalCategory: 'strong',
        weight: weights.EXACT_VERIFIED_PAYER_IDENTIFIER,
        matchedSourceValue: payment.payerPhone,
        studentValue: alias.aliasPhone,
        positive: true,
        explanation: `Payer phone matches a verified payer alias for this student.`,
      }
    }
    if (payment.payerName && normalizePayerName(payment.payerName) === normalizePayerName(alias.aliasName)) {
      return {
        ruleName: 'EXACT_VERIFIED_PAYER_IDENTIFIER',
        signalCategory: 'strong',
        weight: weights.EXACT_VERIFIED_PAYER_IDENTIFIER,
        matchedSourceValue: payment.payerName,
        studentValue: alias.aliasName,
        positive: true,
        explanation: `Payer name matches a verified payer alias for this student.`,
      }
    }
  }
  return null
}

// ─── Medium signals ───

/**
 * NORMALIZED_GUARDIAN_NAME
 * The payer name matches a guardian's normalized name.
 */
export function ruleNormalizedGuardianName(
  payment: PaymentForMatching,
  student: StudentForMatching,
  weights: RuleWeights,
): MatchEvidence | null {
  if (!payment.payerName) return null
  const normalizedPayer = normalizePayerName(payment.payerName)
  if (!normalizedPayer) return null
  for (const contact of student.contacts) {
    if (contact.relation === 'parent' || contact.relation === 'guardian') {
      const normalizedGuardian = normalizePayerName(contact.name)
      if (normalizedGuardian && normalizedGuardian === normalizedPayer) {
        return {
          ruleName: 'NORMALIZED_GUARDIAN_NAME',
          signalCategory: 'medium',
          weight: weights.NORMALIZED_GUARDIAN_NAME,
          matchedSourceValue: payment.payerName,
          studentValue: contact.name,
          positive: true,
          explanation: `Payer name matches the guardian's name.`,
        }
      }
    }
  }
  return null
}

/**
 * NORMALIZED_STUDENT_NAME
 * The payer name matches the student's normalized name.
 */
export function ruleNormalizedStudentName(
  payment: PaymentForMatching,
  student: StudentForMatching,
  weights: RuleWeights,
): MatchEvidence | null {
  if (!payment.payerName) return null
  const normalizedPayer = normalizePayerName(payment.payerName)
  const normalizedStudent = normalizePayerName(student.name)
  if (!normalizedPayer || !normalizedStudent) return null
  if (normalizedPayer === normalizedStudent) {
    return {
      ruleName: 'NORMALIZED_STUDENT_NAME',
      signalCategory: 'medium',
      weight: weights.NORMALIZED_STUDENT_NAME,
      matchedSourceValue: payment.payerName,
      studentValue: student.name,
      positive: true,
      explanation: `Payer name matches the student's name.`,
    }
  }
  return null
}

/**
 * AMOUNT_MATCHES_ONE_OPEN_FEE
 * The payment amount exactly matches exactly one open fee instance for the student.
 */
export function ruleAmountMatchesOneOpenFee(
  payment: PaymentForMatching,
  student: StudentForMatching,
  weights: RuleWeights,
): MatchEvidence | null {
  const paymentAmount = toNumber(payment.amount)
  if (paymentAmount <= 0) return null
  const openFees = student.feeInstances.filter(fi => ['due', 'partial', 'overdue'].includes(fi.status))
  const matchingFees = openFees.filter(fi => {
    const outstanding = toNumber(fi.amount) - toNumber(fi.paidAmount) - toNumber(fi.discount) - toNumber(fi.scholarship) - toNumber(fi.waiver)
    return outstanding === paymentAmount
  })
  if (matchingFees.length === 1) {
    return {
      ruleName: 'AMOUNT_MATCHES_ONE_OPEN_FEE',
      signalCategory: 'medium',
      weight: weights.AMOUNT_MATCHES_ONE_OPEN_FEE,
      matchedSourceValue: String(paymentAmount),
      studentValue: matchingFees[0].description,
      positive: true,
      explanation: `Payment amount equals the student's only open fee instance outstanding balance.`,
    }
  }
  return null
}

// ─── Weak signals ───

/**
 * PARTIAL_NAME_SIMILARITY
 * The payer name has token overlap with the student or guardian name.
 */
export function rulePartialNameSimilarity(
  payment: PaymentForMatching,
  student: StudentForMatching,
  weights: RuleWeights,
): MatchEvidence | null {
  if (!payment.payerName) return null
  const studentSimilarity = nameTokenOverlap(payment.payerName, student.name)
  let maxSimilarity = studentSimilarity
  let matchedName = student.name
  for (const contact of student.contacts) {
    const sim = nameTokenOverlap(payment.payerName, contact.name)
    if (sim > maxSimilarity) {
      maxSimilarity = sim
      matchedName = contact.name
    }
  }
  if (maxSimilarity >= 0.5 && maxSimilarity < 1.0) {
    return {
      ruleName: 'PARTIAL_NAME_SIMILARITY',
      signalCategory: 'weak',
      weight: Math.round(weights.PARTIAL_NAME_SIMILARITY * maxSimilarity),
      matchedSourceValue: payment.payerName,
      studentValue: matchedName,
      positive: true,
      explanation: `Payer name is ${Math.round(maxSimilarity * 100)}% similar to "${matchedName}".`,
    }
  }
  return null
}

// ─── Negative signals ───

/**
 * PHONE_BELONGS_TO_ANOTHER_STUDENT
 * The payer phone belongs to a different student (checked externally).
 */
export function rulePhoneBelongsToAnotherStudent(
  payment: PaymentForMatching,
  otherStudentMatch: boolean,
  weights: RuleWeights,
): MatchEvidence | null {
  if (!payment.payerPhone || !otherStudentMatch) return null
  return {
    ruleName: 'PHONE_BELONGS_TO_ANOTHER_STUDENT',
    signalCategory: 'negative',
    weight: weights.PHONE_BELONGS_TO_ANOTHER_STUDENT,
    matchedSourceValue: payment.payerPhone,
    studentValue: null,
    positive: false,
    explanation: `Phone evidence conflicts — the payer phone belongs to another student.`,
  }
}

/**
 * CANDIDATE_STUDENT_INACTIVE
 * The candidate student is marked inactive.
 */
export function ruleCandidateStudentInactive(
  student: StudentForMatching,
  weights: RuleWeights,
): MatchEvidence | null {
  if (student.active) return null
  return {
    ruleName: 'CANDIDATE_STUDENT_INACTIVE',
    signalCategory: 'negative',
    weight: weights.CANDIDATE_STUDENT_INACTIVE,
    matchedSourceValue: null,
    studentValue: student.name,
    positive: false,
    explanation: `Candidate student is inactive.`,
  }
}

// ─── Helpers ───

function toNumber(v: Decimal | number | string): number {
  if (typeof v === 'number') return v
  if (typeof v === 'string') return Number(v) || 0
  // Decimal
  return Number(v.toString())
}

/**
 * All rule functions (used by the candidate generator).
 */
export const ALL_RULES = [
  ruleExactStudentCodeInDescription,
  ruleExactRegisteredPhone,
  ruleExactGuardianPhone,
  ruleExactVerifiedPayerIdentifier,
  ruleNormalizedGuardianName,
  ruleNormalizedStudentName,
  ruleAmountMatchesOneOpenFee,
  rulePartialNameSimilarity,
]
