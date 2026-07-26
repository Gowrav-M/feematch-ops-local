/**
 * FeeMatch Ops — Matching Rule Weights (Checkpoint 4B).
 *
 * The default rule weights for matching version 4b.1.0. These are the
 * deterministic, versioned weights that produce the same candidate order
 * and score for the same inputs.
 *
 * Weights are NOT percentages. A candidate's total score is the sum of all
 * contributing rule weights (positive for supporting evidence, negative for
 * conflicting evidence). The score is a ranking score, not a statistical
 * probability.
 *
 * Strong signals have high positive weights.
 * Medium signals have moderate positive weights.
 * Weak signals have low positive weights.
 * Negative signals have negative weights (subtract from score).
 */
import type { RuleWeights } from './types'

export const DEFAULT_WEIGHTS: RuleWeights = {
  // ─── Strong signals (individually sufficient for 'high' confidence) ───
  EXACT_STUDENT_CODE_IN_DESCRIPTION: 1000,
  EXACT_REGISTERED_PHONE: 900,
  EXACT_GUARDIAN_PHONE: 850,
  EXACT_VERIFIED_PAYER_IDENTIFIER: 800,
  EXPLICIT_STUDENT_PAYMENT_REFERENCE: 950,
  PREVIOUS_CONFIRMED_PAYER_RELATIONSHIP: 750,

  // ─── Medium signals (contribute to score, not sufficient alone) ───
  NORMALIZED_GUARDIAN_NAME: 300,
  NORMALIZED_STUDENT_NAME: 350,
  PAYER_NAME_PRIOR_CONFIRMED: 250,
  AMOUNT_MATCHES_ONE_OPEN_FEE: 200,
  BRANCH_SOURCE_CONSISTENCY: 100,

  // ─── Weak signals (small contributions, require multiple signals) ───
  PARTIAL_NAME_SIMILARITY: 50,
  PAYMENT_DATE_NEAR_DUE_DATE: 40,
  AMOUNT_NEAR_OUTSTANDING_BALANCE: 60,
  COMMON_PAYER_SURNAME: 30,

  // ─── Negative signals (subtract from score) ───
  PHONE_BELONGS_TO_ANOTHER_STUDENT: -700,
  STUDENT_DIFFERENT_ORGANISATION: -10000, // effectively excludes
  AMOUNT_CONFLICTS_ALL_OPEN_FEES: -200,
  PAYER_CONFIRMED_FOR_ANOTHER_STUDENT: -600,
  MULTIPLE_STUDENTS_EQUALLY_STRONG: -150,
  CANDIDATE_STUDENT_INACTIVE: -500,
  FEE_INSTANCE_ALREADY_SETTLED: -100,
  PAYMENT_DUPLICATE_REFUNDED_REVERSED: -10000, // effectively excludes
}

/**
 * Get the weights for a given rule version. Currently only 4b.1.0 is
 * supported. Future versions will be added here.
 */
export function getWeights(version: string): RuleWeights {
  if (version === CURRENT_RULE_VERSION) {
    return DEFAULT_WEIGHTS
  }
  // For unknown versions, return the current weights (forward-compatible)
  return DEFAULT_WEIGHTS
}

import { CURRENT_RULE_VERSION } from './types'
