/**
 * FeeMatch Ops — Canonical Payment Record (Checkpoint 4A).
 *
 * The single normalized representation that every ingestion adapter produces.
 * All money values are Prisma Decimal (never JavaScript Float). Dates are
 * normalized to UTC while preserving the original source value as a string.
 *
 * CRITICAL: `organizationId` is NEVER trusted from the client. It is always
 * set from the authenticated `FinancialContext` / `OrganisationContext`.
 */
import { Decimal } from '@prisma/client/runtime/library'

/**
 * The canonical normalized payment record produced by every adapter.
 * This is the intermediate representation between parsing and validation.
 */
export interface CanonicalPaymentRecord {
  // ─── Identity (never from client) ───
  organizationId: string
  branchId: string | null
  paymentSourceId: string | null

  // ─── External reference ───
  externalReference: string | null
  utr: string | null

  // ─── Payer ───
  payerName: string | null
  payerPhone: string | null

  // ─── Money (Decimal, never Float) ───
  amount: Decimal
  currency: string

  // ─── Timing (UTC, original preserved) ───
  receivedAt: Date
  originalReceivedAt: string | null

  // ─── Source details ───
  sourceAccount: string | null
  description: string | null

  // ─── Provenance ───
  rawSourceIdentifier: string
  importId: string | null
  importRowId: string | null
  evidenceId: string | null

  // ─── State ───
  verificationState: VerificationState
  duplicateFingerprint: string | null

  // ─── Row metadata ───
  originalRowNumber: number
  normalizationWarnings: string[]
}

export type VerificationState =
  | 'pending'      // not yet validated
  | 'valid'        // validated, ready to commit
  | 'invalid'      // failed validation
  | 'duplicate'    // detected as duplicate

/**
 * The source types supported by the ingestion pipeline.
 */
export const SOURCE_TYPES = [
  'csv',
  'xlsx',
  'bank_statement',
  'gateway_export',
  'upi_export',
  'manual_cash',
  'manual_bank',
] as const
export type SourceType = (typeof SOURCE_TYPES)[number]

/**
 * The canonical system fields that column mappings target.
 */
export const CANONICAL_FIELDS = [
  'externalReference',
  'utr',
  'payerName',
  'payerPhone',
  'amount',
  'receivedAt',
  'description',
  'sourceAccount',
  'paymentStatus',
] as const
export type CanonicalField = (typeof CANONICAL_FIELDS)[number]

/**
 * A column mapping: source column name → canonical field.
 */
export type ColumnMapping = Record<string, CanonicalField>

/**
 * Build an empty CanonicalPaymentRecord with the given organisation and
 * row number. All other fields are set to safe defaults.
 */
export function createEmptyRecord(
  organizationId: string,
  rowNumber: number,
  rawSourceIdentifier: string,
): CanonicalPaymentRecord {
  return {
    organizationId,
    branchId: null,
    paymentSourceId: null,
    externalReference: null,
    utr: null,
    payerName: null,
    payerPhone: null,
    amount: new Decimal(0),
    currency: 'INR',
    receivedAt: new Date(),
    originalReceivedAt: null,
    sourceAccount: null,
    description: null,
    rawSourceIdentifier,
    importId: null,
    importRowId: null,
    evidenceId: null,
    verificationState: 'pending',
    duplicateFingerprint: null,
    originalRowNumber: rowNumber,
    normalizationWarnings: [],
  }
}
