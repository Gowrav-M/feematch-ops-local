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

// File security
export {
  MAX_IMPORT_SIZE_BYTES,
  MAX_XLSX_WORKSHEETS,
  MAX_IMPORT_ROWS,
  MAX_IMPORT_COLUMNS,
  MAX_XLSX_DECOMPRESSION_RATIO,
  MAX_XLSX_DECOMPRESSED_SIZE,
  ALLOWED_IMPORT_MIME_TYPES,
  verifyImportFile,
  hasCsvFormulaInjection,
  escapeCsvFormulaInjection,
  checkDecompressionRatio,
} from './file-security'

// Adapters
export { parseCsv, csvAdapter } from './csv-adapter'
export { parseXlsx, xlsxAdapter } from './xlsx-adapter'
export { getAdapterForSource, getAdapterForFile, manualCashAdapter, manualBankAdapter, FILE_ADAPTERS } from './registry'

// Validation
export { validateRecord, MAX_PAYMENT_AMOUNT, SUPPORTED_CURRENCIES } from './validation'

// Duplicate detection
export { computeFingerprint, classifyDuplicate } from './duplicate-detection'
export type { DuplicateClassification, DuplicateMatch } from './duplicate-detection'

// Commit, rollback, error-report (added in milestone 5)
export { commitImport } from './commit'
export { rollbackImport, checkRollbackEligibility } from './rollback'
export { generateErrorReport } from './error-report'
