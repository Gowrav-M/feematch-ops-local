/**
 * FeeMatch Ops — Financial Service Layer Errors (Checkpoint 3).
 *
 * Every financial command returns a `FinancialResult` rather than throwing.
 * Domain errors are encoded as a typed `error.code` so the API layer can map
 * them to deterministic HTTP status codes (see `toHttpStatus`).
 */
import type { FinancialResult } from './types'

export type FinancialErrorCode =
  | 'AUTH_REQUIRED'
  | 'AUTH_FORBIDDEN'
  | 'VALIDATION_FAILED'
  | 'NOT_FOUND_PAYMENT'
  | 'NOT_FOUND_STUDENT'
  | 'NOT_FOUND_FEE_INSTANCE'
  | 'NOT_FOUND_ALLOCATION'
  | 'NOT_FOUND_REFUND'
  | 'NOT_FOUND_CREDIT'
  | 'NOT_FOUND_MATCH'
  | 'NOT_FOUND_ORGANISATION'
  | 'STATE_PAYMENT_DUPLICATE'
  | 'STATE_PAYMENT_REFUNDED'
  | 'STATE_PAYMENT_REVERSED'
  | 'STATE_FEE_SETTLED'
  | 'STATE_INSUFFICIENT_BALANCE'
  | 'STATE_OVERALLOCATION'
  | 'STATE_CREDIT_CONSUMED'
  | 'STATE_CREDIT_REVERSED'
  | 'STATE_CREDIT_INACTIVE'
  | 'STATE_INSUFFICIENT_CREDIT'
  | 'STATE_ALREADY_REVERSED'
  | 'STATE_REFUND_EXCEEDED'
  | 'STATE_DUPLICATE_ALREADY_MARKED'
  | 'STATE_MATCH_ALREADY_CONFIRMED'
  | 'CONCURRENT_UPDATE'
  | 'CONFLICT_DUPLICATE_FEE_INSTANCE'
  | 'CONFLICT_DUPLICATE_REFERENCE'
  | 'IDEMPOTENCY_PENDING'
  | 'IDEMPOTENCY_CONFLICT'
  | 'INVARIANT_VIOLATION'
  | 'INTERNAL_ERROR'

/**
 * Map a financial error code to a deterministic HTTP status code.
 */
export function toHttpStatus(code: FinancialErrorCode | string): number {
  switch (code) {
    case 'AUTH_REQUIRED':
      return 401
    case 'AUTH_FORBIDDEN':
      return 403
    case 'VALIDATION_FAILED':
      return 400
    case 'NOT_FOUND_PAYMENT':
    case 'NOT_FOUND_STUDENT':
    case 'NOT_FOUND_FEE_INSTANCE':
    case 'NOT_FOUND_ALLOCATION':
    case 'NOT_FOUND_REFUND':
    case 'NOT_FOUND_CREDIT':
    case 'NOT_FOUND_MATCH':
    case 'NOT_FOUND_ORGANISATION':
      return 404
    case 'IDEMPOTENCY_PENDING':
    case 'IDEMPOTENCY_CONFLICT':
    case 'CONCURRENT_UPDATE':
    case 'CONFLICT_DUPLICATE_FEE_INSTANCE':
    case 'CONFLICT_DUPLICATE_REFERENCE':
      return 409
    case 'STATE_PAYMENT_DUPLICATE':
    case 'STATE_PAYMENT_REFUNDED':
    case 'STATE_PAYMENT_REVERSED':
    case 'STATE_FEE_SETTLED':
    case 'STATE_INSUFFICIENT_BALANCE':
    case 'STATE_OVERALLOCATION':
    case 'STATE_CREDIT_CONSUMED':
    case 'STATE_CREDIT_REVERSED':
    case 'STATE_ALREADY_REVERSED':
    case 'STATE_REFUND_EXCEEDED':
    case 'STATE_DUPLICATE_ALREADY_MARKED':
    case 'STATE_MATCH_ALREADY_CONFIRMED':
      return 422
    case 'INVARIANT_VIOLATION':
    case 'INTERNAL_ERROR':
    default:
      return 500
  }
}

/** Convenience factory for a validation error. */
export function validationError(
  message: string,
  fieldErrors?: Record<string, string[]>,
): FinancialResult<never> {
  return {
    ok: false,
    error: { code: 'VALIDATION_FAILED', message, fieldErrors },
  }
}

/** Convenience factory for a not-found error. */
export function notFound(code: FinancialErrorCode, message: string): FinancialResult<never> {
  return { ok: false, error: { code, message } }
}

/** Convenience factory for a state error (422). */
export function stateError(code: FinancialErrorCode, message: string): FinancialResult<never> {
  return { ok: false, error: { code, message } }
}

/** Convenience factory for a conflict error (409). */
export function conflictError(code: FinancialErrorCode, message: string): FinancialResult<never> {
  return { ok: false, error: { code, message } }
}
