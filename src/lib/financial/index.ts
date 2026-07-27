/**
 * FeeMatch Ops — Financial Service Layer (Checkpoint 3).
 *
 * Public API for all financial commands. API routes import from here.
 *
 * Every command:
 *   - requires an authenticated `FinancialContext` (organisation-scoped)
 *   - requires the correct permission (enforced by the API route, not here,
 *     so commands can be unit-tested without auth context)
 *   - validates input with strict Zod schemas
 *   - verifies all records belong to the active organisation
 *   - accepts an idempotency key
 *   - runs inside `prisma.$transaction`
 *   - uses Prisma Decimal for all money calculations
 *   - preserves financial invariants
 *   - creates an immutable audit event in the same transaction
 *   - returns a deterministic typed `FinancialResult`
 *   - rolls back fully if any step fails
 */

// Foundation
export type { FinancialContext, FinancialResult } from './types'
export { ok, err, toDecimal, decimalToNumber, isPositive, isZero, isNegative } from './types'
export {
  validationError,
  notFound,
  stateError,
  conflictError,
  toHttpStatus,
} from './errors'
export type { FinancialErrorCode } from './errors'
export { hashRequest, withIdempotency } from './idempotency'
export { writeAudit } from './audit'
export type { AuditPayload } from './audit'
export {
  invariantPaymentAllocationWithinAmount,
  invariantRefundWithinAmount,
  invariantCreditConsumptionWithinAmount,
  invariantFeeInstancePaidMatchesAllocations,
  checkPaymentInvariants,
  checkFeeInstanceInvariants,
  checkCreditInvariants,
} from './invariants'
export {
  getPaymentAvailableBalance,
  getPaymentRefundableBalance,
  getFeeInstanceOpenBalance,
  getFeeInstanceCharge,
  getCreditAvailableBalance,
} from './balances'
export { toFinancialContext } from './context'
export { toNextResponse, financialHandleError } from './api-response'

// Validation schemas + input types
export {
  createPaymentSchema,
  allocatePaymentSchema,
  splitPaymentSchema,
  createStudentCreditSchema,
  consumeStudentCreditSchema,
  issueRefundSchema,
  reverseAllocationSchema,
  reverseRefundSchema,
  reverseCreditSchema,
  markPaymentDuplicateSchema,
  unmarkPaymentDuplicateSchema,
  confirmPaymentMatchSchema,
  generateReceiptSchema,
} from './validation'
export type {
  CreatePaymentInput,
  AllocatePaymentInput,
  SplitPaymentInput,
  CreateStudentCreditInput,
  ConsumeStudentCreditInput,
  IssueRefundInput,
  ReverseAllocationInput,
  ReverseRefundInput,
  ReverseCreditInput,
  MarkPaymentDuplicateInput,
  UnmarkPaymentDuplicateInput,
  ConfirmPaymentMatchInput,
  GenerateReceiptInput,
} from './validation'

// Commands
export { createPayment } from './create-payment'
export type { CreatePaymentResult } from './create-payment'

export { allocatePayment, allocatePaymentTx } from './allocate-payment'
export type { AllocatePaymentResult } from './allocate-payment'

export { splitPayment } from './split-payment'
export type { SplitPaymentResult } from './split-payment'

export { createStudentCredit, createStudentCreditTx } from './create-student-credit'
export type { CreateStudentCreditResult } from './create-student-credit'

export { consumeStudentCredit, consumeStudentCreditTx } from './consume-student-credit'
export type { ConsumeStudentCreditResult } from './consume-student-credit'

export { reverseAllocation } from './reverse-allocation'
export type { ReverseAllocationResult } from './reverse-allocation'

export { issueRefund } from './issue-refund'
export type { IssueRefundResult } from './issue-refund'

export { reverseRefund } from './reverse-refund'
export type { ReverseRefundResult } from './reverse-refund'

export { markPaymentDuplicate, markPaymentDuplicateTx, unmarkPaymentDuplicate } from './mark-payment-duplicate'
export type { MarkPaymentDuplicateResult } from './mark-payment-duplicate'

export { confirmPaymentMatch, confirmPaymentMatchTx } from './confirm-payment-match'
export type { ConfirmPaymentMatchResult } from './confirm-payment-match'

export { generateReceipt } from './generate-receipt'
export type { GenerateReceiptResult } from './generate-receipt'

export { reverseCredit } from './reverse-credit'
export type { ReverseCreditResult } from './reverse-credit'
