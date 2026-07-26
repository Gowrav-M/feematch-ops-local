/**
 * FeeMatch Ops — Matching Types (Checkpoint 4B).
 *
 * Shared types for the deterministic matching and reconciliation engine.
 * The matching engine is deterministic and versioned — the same payment +
 * student data + rule version must produce the same candidate order and
 * score.
 *
 * A score is a deterministic ranking score (weight sum), NOT a statistical
 * probability. Confidence bands (verified/high/medium/low/conflicting)
 * are presented to users instead of percentages.
 */
import type { Decimal } from '@prisma/client/runtime/library'

// ─── Rule version ───

export const CURRENT_RULE_VERSION = '4b.1.0'

export interface RuleVersion {
  version: string
  description: string
  weights: RuleWeights
}

// ─── Confidence bands ───

export type ConfidenceBand = 'verified' | 'high' | 'medium' | 'low' | 'conflicting'

// ─── Signal categories ───

export type SignalCategory = 'strong' | 'medium' | 'weak' | 'negative'

// ─── Evidence ───

export interface MatchEvidence {
  ruleName: string
  signalCategory: SignalCategory
  weight: number // contribution to score (can be negative for conflicts)
  matchedSourceValue: string | null
  studentValue: string | null
  positive: boolean // true = supporting, false = conflicting
  explanation: string // human-readable
}

// ─── Candidate ───

export interface MatchCandidate {
  studentId: string
  studentName: string
  studentCode: string
  batchName: string | null
  branchName: string | null
  totalScore: number
  confidenceBand: ConfidenceBand
  rank: number
  requiresReview: boolean
  evidence: MatchEvidence[]
  positiveEvidence: MatchEvidence[]
  conflictingEvidence: MatchEvidence[]
  feeInstanceSuggestion: FeeInstanceSuggestion | null
}

export interface FeeInstanceSuggestion {
  feeInstanceId: string
  description: string
  outstandingBalance: number
  suggestionType: 'exact_fit' | 'partial_payment' | 'split_payment' | 'surplus_credit' | 'no_open_fee'
  explanation: string
}

// ─── Payment + Student data for matching ───

export interface PaymentForMatching {
  id: string
  organizationId: string
  amount: Decimal | number | string
  payerName: string | null
  payerPhone: string | null
  utr: string | null
  reference: string | null
  description: string | null
  paidAt: Date
  type: string
  sourceId: string | null
  status: string
}

export interface StudentForMatching {
  id: string
  organizationId: string
  studentCode: string
  name: string
  branchId: string | null
  batchId: string | null
  active: boolean
  contacts: StudentContactForMatching[]
  aliases: PayerAliasForMatching[]
  feeInstances: FeeInstanceForMatching[]
}

export interface StudentContactForMatching {
  id: string
  relation: string // parent|guardian|self
  name: string
  phone: string
  isPrimary: boolean
}

export interface PayerAliasForMatching {
  id: string
  aliasName: string
  aliasPhone: string | null
}

export interface FeeInstanceForMatching {
  id: string
  description: string
  amount: Decimal | number | string
  paidAmount: Decimal | number | string
  discount: Decimal | number | string
  scholarship: Decimal | number | string
  waiver: Decimal | number | string
  status: string
  dueDate: Date
}

// ─── Rule weights ───

export interface RuleWeights {
  // Strong signals
  EXACT_STUDENT_CODE_IN_DESCRIPTION: number
  EXACT_REGISTERED_PHONE: number
  EXACT_GUARDIAN_PHONE: number
  EXACT_VERIFIED_PAYER_IDENTIFIER: number
  EXPLICIT_STUDENT_PAYMENT_REFERENCE: number
  PREVIOUS_CONFIRMED_PAYER_RELATIONSHIP: number

  // Medium signals
  NORMALIZED_GUARDIAN_NAME: number
  NORMALIZED_STUDENT_NAME: number
  PAYER_NAME_PRIOR_CONFIRMED: number
  AMOUNT_MATCHES_ONE_OPEN_FEE: number
  BRANCH_SOURCE_CONSISTENCY: number

  // Weak signals
  PARTIAL_NAME_SIMILARITY: number
  PAYMENT_DATE_NEAR_DUE_DATE: number
  AMOUNT_NEAR_OUTSTANDING_BALANCE: number
  COMMON_PAYER_SURNAME: number

  // Negative signals (subtract from score)
  PHONE_BELONGS_TO_ANOTHER_STUDENT: number
  STUDENT_DIFFERENT_ORGANISATION: number
  AMOUNT_CONFLICTS_ALL_OPEN_FEES: number
  PAYER_CONFIRMED_FOR_ANOTHER_STUDENT: number
  MULTIPLE_STUDENTS_EQUALLY_STRONG: number
  CANDIDATE_STUDENT_INACTIVE: number
  FEE_INSTANCE_ALREADY_SETTLED: number
  PAYMENT_DUPLICATE_REFUNDED_REVERSED: number
}

// ─── Decision types ───

export type DecisionType =
  | 'confirm'
  | 'reject'
  | 'reverse'
  | 'reopen'
  | 'unable_to_resolve'
  | 'duplicate'

export type CaseStatus =
  | 'unmatched'
  | 'evaluating'
  | 'suggested'
  | 'review_required'
  | 'confirmed'
  | 'rejected'
  | 'duplicate'
  | 'unable_to_resolve'
