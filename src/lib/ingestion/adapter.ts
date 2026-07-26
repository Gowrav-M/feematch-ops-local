/**
 * FeeMatch Ops — Payment Ingestion Adapter Interface (Checkpoint 4A).
 *
 * Every source format (CSV, XLSX, bank statement, gateway export, UPI export,
 * manual entry) implements this interface. The adapter is responsible for:
 *   - detecting whether it can handle a given file/content
 *   - parsing the file into raw rows (arrays of key-value pairs)
 *   - suggesting a column mapping based on header aliases
 *   - normalizing a raw row into a CanonicalPaymentRecord
 *   - validating a normalized record
 *
 * Adapters NEVER commit payments — that's the commit phase's job. They only
 * parse, normalize, and validate.
 */
import type { CanonicalPaymentRecord, ColumnMapping, SourceType } from './canonical'

/**
 * A raw row as parsed from the source file. Keys are column headers (or
 * column letters for XLSX); values are strings.
 */
export type RawRow = Record<string, string>

/**
 * A parsed worksheet / file — the raw rows plus metadata about the source.
 */
export interface ParsedFile {
  sourceType: SourceType
  fileName: string
  totalRows: number
  headers: string[]
  rows: RawRow[]
  warnings: string[]
}

/**
 * The result of validating a normalized record.
 */
export interface ValidationResult {
  valid: boolean
  issues: ValidationIssue[]
}

export interface ValidationIssue {
  code: string
  message: string
  fieldName: string | null
  rawValue: string | null
  recommendedCorrection: string | null
  severity: 'error' | 'warning'
}

/**
 * The adapter interface. Every source format implements this.
 */
export interface PaymentIngestionAdapter {
  /** The source type this adapter handles. */
  readonly sourceType: SourceType

  /**
   * Detect whether this adapter can handle the given file. Checks magic
   * bytes, extension, and/or content type.
   */
  detectFormat(opts: {
    fileName: string
    mimeType: string
    buffer: Buffer
  }): boolean

  /**
   * Parse the file into raw rows. Does NOT normalize or validate — just
   * extracts the data as-is from the source format.
   */
  parse(opts: {
    buffer: Buffer
    fileName: string
    organizationId: string
    maxRows?: number
    maxColumns?: number
  }): Promise<ParsedFile>

  /**
   * Suggest a column mapping based on the headers. Returns a mapping of
   * source column → canonical field. Only includes confident matches.
   */
  suggestColumnMapping(headers: string[]): ColumnMapping

  /**
   * Normalize a raw row into a CanonicalPaymentRecord using the given
   * column mapping. Adds normalization warnings for ambiguous values.
   */
  normalizeRow(opts: {
    rawRow: RawRow
    mapping: ColumnMapping
    organizationId: string
    rowNumber: number
    paymentSourceId?: string | null
  }): CanonicalPaymentRecord

  /**
   * Validate a normalized record. Returns issues with error codes and
   * recommended corrections.
   */
  validateRow(record: CanonicalPaymentRecord): ValidationResult
}
