// Temporary foundation-only index — full index restored after Milestone 4.
export type { FinancialContext, FinancialResult } from './types'
export { ok, err, toDecimal } from './types'
export { toHttpStatus } from './errors'
export { hashRequest, withIdempotency } from './idempotency'
export { writeAudit } from './audit'
export type { AuditPayload } from './audit'
export { checkPaymentInvariants, checkFeeInstanceInvariants, checkCreditInvariants } from './invariants'
export { getPaymentAvailableBalance, getPaymentRefundableBalance, getFeeInstanceOpenBalance, getFeeInstanceCharge, getCreditAvailableBalance } from './balances'
export { toFinancialContext } from './context'
export { toNextResponse, financialHandleError } from './api-response'
export {
  createPaymentSchema, allocatePaymentSchema, splitPaymentSchema,
  createStudentCreditSchema, consumeStudentCreditSchema, issueRefundSchema,
  reverseAllocationSchema, reverseRefundSchema, reverseCreditSchema,
  markPaymentDuplicateSchema, unmarkPaymentDuplicateSchema,
  confirmPaymentMatchSchema, generateReceiptSchema,
} from './validation'
