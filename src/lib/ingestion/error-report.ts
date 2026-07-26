/**
 * FeeMatch Ops — Error Report Generator (Checkpoint 4A).
 *
 * Generates a safe CSV error report containing:
 *   - original row number
 *   - payment reference
 *   - normalized amount
 *   - validation error code
 *   - human-readable error
 *   - recommended correction
 *
 * Prevents CSV formula injection by escaping values beginning with
 * =, +, -, @.
 */
import { escapeCsvFormulaInjection } from './file-security'

export interface ErrorReportRow {
  rowNumber: number
  paymentReference: string | null
  normalizedAmount: string | null
  errorCode: string
  errorMessage: string
  recommendedCorrection: string | null
  severity: string
}

/**
 * Generate a CSV error report from a list of validation issues.
 *
 * The CSV is formula-injection-escaped: any cell value beginning with
 * =, +, -, or @ is prefixed with a single quote.
 */
export function generateErrorReport(rows: ErrorReportRow[]): string {
  const headers = [
    'Row Number',
    'Payment Reference',
    'Normalized Amount',
    'Error Code',
    'Error Message',
    'Recommended Correction',
    'Severity',
  ]

  const lines = [headers.map(escapeCsv).join(',')]

  for (const row of rows) {
    const values = [
      String(row.rowNumber),
      row.paymentReference ?? '',
      row.normalizedAmount ?? '',
      row.errorCode,
      row.errorMessage,
      row.recommendedCorrection ?? '',
      row.severity,
    ].map(escapeCsv)

    lines.push(values.join(','))
  }

  return lines.join('\n')
}

/**
 * Escape a single CSV cell value: wrap in quotes if it contains commas,
 * quotes, or newlines; escape formula-injection prefixes.
 */
function escapeCsv(value: string): string {
  const escaped = escapeCsvFormulaInjection(value)
  if (escaped.includes(',') || escaped.includes('"') || escaped.includes('\n')) {
    return `"${escaped.replace(/"/g, '""')}"`
  }
  return escaped
}
