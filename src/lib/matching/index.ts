/**
 * FeeMatch Ops — Deterministic Matching & Reconciliation Engine (Checkpoint 4B).
 *
 * Public API for the matching engine. API routes import from here.
 *
 * The matching engine is deterministic and versioned. The same payment +
 * student data + rule version must produce the same candidate order and
 * score. A score is a deterministic ranking score, NOT a statistical
 * probability.
 */

// Types
export type {
  RuleVersion,
  ConfidenceBand,
  SignalCategory,
  MatchEvidence,
  MatchCandidate,
  FeeInstanceSuggestion,
  PaymentForMatching,
  StudentForMatching,
  StudentContactForMatching,
  PayerAliasForMatching,
  FeeInstanceForMatching,
  RuleWeights,
  DecisionType,
  CaseStatus,
} from './types'
export { CURRENT_RULE_VERSION } from './types'

// Weights
export { DEFAULT_WEIGHTS, getWeights } from './weights'

// Normalization
export {
  normalizeWhitespace,
  normalizeNameForComparison,
  removeHonorifics,
  expandInitials,
  reorderLastCommaFirst,
  normalizePayerName,
  normalizePhoneForComparison,
  normalizeStudentCode,
  tokenizeDescription,
  extractUpiHandle,
  extractStudentCodeFromDescription,
  nameTokenOverlap,
} from './normalization'

// Rules
export {
  ruleExactStudentCodeInDescription,
  ruleExactRegisteredPhone,
  ruleExactGuardianPhone,
  ruleExactVerifiedPayerIdentifier,
  ruleNormalizedGuardianName,
  ruleNormalizedStudentName,
  ruleAmountMatchesOneOpenFee,
  rulePartialNameSimilarity,
  rulePhoneBelongsToAnotherStudent,
  ruleCandidateStudentInactive,
  ALL_RULES,
} from './rules'

// Evidence
export { splitEvidence, computeTotalScore, summarizeEvidence } from './evidence'

// Candidate generator + ranker + confidence + conflicts
export { generateCandidatesForPayment, MAX_CANDIDATES } from './candidate-generator'
export { rankCandidates } from './candidate-ranker'
export { classifyConfidenceBand, describeConfidenceBand } from './confidence'
export {
  detectMultipleStudentsEquallyStrong,
  detectAmountConflictsAllOpenFees,
  detectFeeInstanceAlreadySettled,
  detectPaymentInvalidState,
} from './conflicts'

// Fee suggestions
export { suggestFeeInstance } from './fee-suggestions'

// Reconciliation case + decisions (added in milestone 4)
export { generateCandidatesForCase, regenerateCandidatesForCase } from './reconciliation-case'
export type { GenerateResult } from './reconciliation-case'

// Decisions (added in milestone 4)
export { confirmCandidate, rejectCandidate, reverseDecision, reopenCase, markUnableToResolve } from './decisions'
export type { DecisionResult } from './decisions'

// Previous payer relationships (Checkpoint 4B hardening)
export {
  fetchPriorConfirmedPayments,
  checkPreviousPhoneRelationship,
  checkPreviousNameRelationship,
  checkPreviousUpiHandleRelationship,
  checkPreviousSourceAccountRelationship,
} from './previous-relationships'
