/**
 * FeeMatch Ops — Payment Ingestion Pipeline (Checkpoint 4A).
 *
 * Public API for the ingestion pipeline. API routes import from here.
 *
 * Pipeline stages:
 *   1. Parse  — file → raw rows (CSV/XLSX adapters)
 *   2. Map    — headers → canonical fields (column mapping)
 *   3. Normalize — raw row → CanonicalPaymentRecord
 *   4. Validate — check for missing/invalid fields
 *   5. Detect duplicates — fingerprint + classification
 *   6. Preview — show results without committing
 *   7. Commit — call createPayment for each valid, approved row
 */

// Canonical model
export type { CanonicalPaymentRecord, VerificationState, SourceType, CanonicalField, ColumnMapping } from './canonical'
export { SOURCE_TYPES, CANONICAL_FIELDS, createEmptyRecord } from './canonical'

// Adapter interface
export type { RawRow, ParsedFile, ValidationResult, ValidationIssue, PaymentIngestionAdapter } from './adapter'

// Column mapping
export { COLUMN_ALIASES, normalizeHeader, suggestMapping } from './column-mapping'

// Normalization
export { normalizeAmount, normalizeDate, normalizePhone, normalizePayerName, normalizeUtr, normalizeWhitespace } from './normalization'

// Adapters, validation, duplicate detection, commit, rollback, error-report
// are added in milestones 3-5. This index will be extended then.
