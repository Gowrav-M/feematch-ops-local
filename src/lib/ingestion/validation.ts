/**
 * FeeMatch Ops — Ingestion Validation (Checkpoint 4A).
 *
 * Validates a CanonicalPaymentRecord after normalization. Returns issues with
 * error codes and recommended corrections.
 *
 * Rules:
 *   - zero amount → INVALID_AMOUNT (error)
 *   - negative amount → INVALID_AMOUNT (error, unless explicitly recognized as refund/reversal)
 *   - invalid date → MALFORMED_DATE (error, but normalization already handles this)
 *   - missing reference where source requires one → MISSING_REFERENCE (error)
 *   - malformed phone → MALFORMED_PHONE (warning, set to null)
 *   - unsupported currency → UNSUPPORTED_CURRENCY (error)
 *   - values exceeding configured limits → AMOUNT_EXCEEDS_LIMIT (error)
 *
 * Never silently coerce an ambiguous value.
 */
import type { CanonicalPaymentRecord } from './canonical'
import type { ValidationResult, ValidationIssue } from './adapter'
import { Decimal } from '@prisma/client/runtime/library'

export const MAX_PAYMENT_AMOUNT = new Decimal(1e12) // 999,999,999,999.99
export const SUPPORTED_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED']

/**
 * Validate a normalized record.
 */
export function validateRecord(record: CanonicalPaymentRecord): ValidationResult {
  const issues: ValidationIssue[] = []

  // Amount validation
  if (record.amount.isZero()) {
    issues.push({
      code: 'INVALID_AMOUNT',
      message: 'Amount must be greater than zero',
      fieldName: 'amount',
      rawValue: record.amount.toString(),
      recommendedCorrection: 'Enter a positive amount',
      severity: 'error',
    })
  } else if (record.amount.isNegative()) {
    issues.push({
      code: 'INVALID_AMOUNT',
      message: 'Negative amounts are not supported (use the refund workflow for reversals)',
      fieldName: 'amount',
      rawValue: record.amount.toString(),
      recommendedCorrection: 'Enter a positive amount, or use the refund workflow',
      severity: 'error',
    })
  } else if (record.amount.gt(MAX_PAYMENT_AMOUNT)) {
    issues.push({
      code: 'AMOUNT_EXCEEDS_LIMIT',
      message: `Amount ${record.amount.toString()} exceeds the maximum supported value`,
      fieldName: 'amount',
      rawValue: record.amount.toString(),
      recommendedCorrection: `Enter an amount less than ${MAX_PAYMENT_AMOUNT.toString()}`,
      severity: 'error',
    })
  }

  // Currency validation
  if (!SUPPORTED_CURRENCIES.includes(record.currency)) {
    issues.push({
      code: 'UNSUPPORTED_CURRENCY',
      message: `Currency "${record.currency}" is not supported`,
      fieldName: 'currency',
      rawValue: record.currency,
      recommendedCorrection: `Use one of: ${SUPPORTED_CURRENCIES.join(', ')}`,
      severity: 'error',
    })
  }

  // Reference validation — at least one of utr or externalReference must be present
  if (!record.utr && !record.externalReference) {
    issues.push({
      code: 'MISSING_REFERENCE',
      message: 'Either UTR or external reference is required',
      fieldName: 'utr',
      rawValue: null,
      recommendedCorrection: 'Map a column to UTR or external reference',
      severity: 'error',
    })
  }

  // Payer name validation — recommended but not required
  if (!record.payerName) {
    issues.push({
      code: 'MISSING_PAYER_NAME',
      message: 'Payer name is empty — manual review recommended',
      fieldName: 'payerName',
      rawValue: null,
      recommendedCorrection: 'Map a column to payer name',
      severity: 'warning',
    })
  }

  // Phone validation — warnings are already added during normalization
  // (malformed phone is set to null with a warning)

  // Date validation
  if (record.receivedAt.getTime() > Date.now() + 86400000) {
    // More than 1 day in the future
    issues.push({
      code: 'FUTURE_DATE',
      message: 'Received date is in the future',
      fieldName: 'receivedAt',
      rawValue: record.originalReceivedAt,
      recommendedCorrection: 'Verify the date format and timezone',
      severity: 'warning',
    })
  }

  const errors = issues.filter((i) => i.severity === 'error')
  return {
    valid: errors.length === 0,
    issues,
  }
}
