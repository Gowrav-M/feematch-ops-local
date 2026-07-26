# Checkpoint 3 — Commands

All 13 financial commands live in `src/lib/financial/`. Every command:

1. validates input with strict Zod schemas
2. requires permission (enforced by the API route, not the command)
3. verifies organisation ownership of every referenced record
4. accepts an idempotency key
5. executes inside `prisma.$transaction`
6. safely serialises concurrent mutations via `SELECT ... FOR UPDATE`
7. uses Prisma Decimal arithmetic (never JavaScript Float)
8. verifies financial invariants before commit
9. creates an immutable audit event in the same transaction
10. returns a typed `FinancialResult<T>`

## createPayment

**File**: `create-payment.ts`
**Permission**: `payments.import`
**Schema**: `createPaymentSchema`

Creates a new Payment record. Idempotent via `(organizationId, utr)` unique index when a UTR is supplied.

**Input**: `{ type, amount, payerName?, payerPhone?, utr?, reference?, paidAt?, sourceId?, idempotencyKey?, note? }`
**Result**: `{ id, amount, type, status, utr, receivedAt }`

## allocatePayment

**File**: `allocate-payment.ts`
**Permission**: `payments.reconcile`
**Schema**: `allocatePaymentSchema`

Allocates an amount from a payment to a fee instance. Row-locks Payment + FeeInstance.

**Rules**:
- amount > 0
- payment must NOT be `duplicate`, `refund`, or reversed
- allocation cannot exceed available payment balance
- allocation cannot exceed open fee-instance balance
- settled fee instances cannot receive extra allocation
- partial allocation is allowed
- remaining payment value stays explicitly unallocated

**Input**: `{ paymentId, studentId, feeInstanceId, amount, idempotencyKey?, note? }`
**Result**: `{ allocationId, paymentId, feeInstanceId, studentId, amount, paymentStatusAfter, feeInstanceStatusAfter, paymentRemaining, feeInstanceRemaining }`

## splitPayment

**File**: `split-payment.ts`
**Permission**: `payments.reconcile`
**Schema**: `splitPaymentSchema`

Allocates one payment across multiple fee instances in a single atomic transaction. All-or-nothing.

**Rules**:
- validate the total BEFORE writing anything
- rollback ALL allocations if any one is invalid
- prevent duplicate fee-instance entries in the request
- preserve any remaining unallocated payment value

**Input**: `{ paymentId, studentId, allocations: [{feeInstanceId, amount}], idempotencyKey?, note? }`
**Result**: `{ paymentId, studentId, allocations: [...], totalAllocated, paymentStatusAfter, paymentRemaining }`

## createStudentCredit

**File**: `create-student-credit.ts`
**Permission**: `payments.reconcile`
**Schema**: `createStudentCreditSchema`

Creates an auditable StudentCredit record. Credits are NOT implicit — they must be explicitly created from a payment surplus, manual adjustment, or a reversal.

**Input**: `{ studentId, paymentId?, amount, source: 'overpayment'|'adjustment'|'reversal', idempotencyKey?, note? }`
**Result**: `{ creditId, studentId, paymentId, amount, source, status }`

## consumeStudentCredit

**File**: `consume-student-credit.ts`
**Permission**: `payments.reconcile`
**Schema**: `consumeStudentCreditSchema`

Applies part (or all) of a StudentCredit to a fee instance. Creates a CreditConsumption row as the auditable record. Row-locks StudentCredit + re-fetches after lock.

**Rules**:
- credit must be `active` (not consumed or reversed)
- amount cannot exceed available credit balance
- fee instance must be open
- amount cannot exceed open fee-instance balance
- creates CreditConsumption row (not just a silent bump)

**Input**: `{ creditId, studentId, feeInstanceId, amount, idempotencyKey?, note? }`
**Result**: `{ consumptionId, creditId, feeInstanceId, studentId, amount, creditRemaining, feeInstanceRemaining, creditStatusAfter, feeInstanceStatusAfter }`

## reverseCredit

**File**: `reverse-credit.ts`
**Permission**: `payments.reconcile`
**Schema**: `reverseCreditSchema`

Reverses the unconsumed portion of a StudentCredit. Creates a Reversal row; marks the credit as `reversed`. The credit's `consumedAmount` is preserved for audit.

**Input**: `{ creditId, reason, idempotencyKey?, note? }`
**Result**: `{ reversalId, creditId, amount, status }`

## reverseAllocation

**File**: `reverse-allocation.ts`
**Permission**: `payments.reconcile`
**Schema**: `reverseAllocationSchema`

Creates a compensating Reversal record that nullifies an allocation. The original PaymentAllocation row is preserved (never deleted).

**Rules**:
- prevents reversing the same allocation twice
- recalculates payment status (split/unmatched)
- re-opens fee instance status if it was 'paid'

**Input**: `{ allocationId, reason, idempotencyKey?, note? }`
**Result**: `{ reversalId, allocationId, paymentId, feeInstanceId, amount, paymentStatusAfter, feeInstanceStatusAfter }`

## issueRefund

**File**: `issue-refund.ts`
**Permission**: `refunds.issue`
**Schema**: `issueRefundSchema`

Records a refund against a payment. Row-locks Payment.

**Rules**:
- amount > 0
- amount cannot exceed refundable balance (min of amount-refunded and available balance)
- reason is required
- rejects duplicate payments

**Input**: `{ paymentId, amount, reason, idempotencyKey?, note? }`
**Result**: `{ refundId, paymentId, amount, reason, status, refundableRemaining }`

## reverseRefund

**File**: `reverse-refund.ts`
**Permission**: `refunds.issue`
**Schema**: `reverseRefundSchema`

Reverses a previously-issued refund by creating a Reversal record and marking the Refund as `reversed`.

**Rules**:
- the refund must be `processed` (not already reversed)
- prevents reversing the same refund twice
- recalculates payment status

**Input**: `{ refundId, reason, idempotencyKey?, note? }`
**Result**: `{ reversalId, refundId, paymentId, amount, paymentStatusAfter }`

## markPaymentDuplicate / unmarkPaymentDuplicate

**File**: `mark-payment-duplicate.ts`
**Permission**: `payments.reconcile`

`markPaymentDuplicate` marks a payment as a confirmed duplicate of another payment. The duplicate remains in the database (for audit) but is excluded from unique financial totals and cannot be allocated.

`unmarkPaymentDuplicate` restores a false-positive duplicate to `unmatched` status.

**Rules**:
- both payments must exist in the active organisation
- the payment being marked must NOT have active allocations (reverse them first)
- confirmed duplicates cannot be allocated
- confirmed duplicates are excluded from unique totals (I5)

**Input (mark)**: `{ paymentId, originalPaymentId, reason, idempotencyKey?, note? }`
**Input (unmark)**: `{ paymentId, reason, idempotencyKey?, note? }`
**Result**: `{ paymentId, originalPaymentId, status }` / `{ paymentId, status }`

## confirmPaymentMatch

**File**: `confirm-payment-match.ts`
**Permission**: `payments.reconcile`
**Schema**: `confirmPaymentMatchSchema`

Confirms a payment→student match without allocating. Allocations are a separate command.

**Rules**:
- payment must NOT be duplicate or refunded
- if a previous confirmed match exists for a different student, it is rejected
- if the same student is already matched, returns `STATE_MATCH_ALREADY_CONFIRMED`

**Input**: `{ paymentId, studentId, note?, idempotencyKey? }`
**Result**: `{ matchId, paymentId, studentId, status }`

## generateReceipt

**File**: `generate-receipt.ts`
**Permission**: `receipts.generate`
**Schema**: `generateReceiptSchema`

Generates a printable HTML receipt for a confirmed payment. HTML-escaped to prevent XSS.

**Input**: `{ paymentId, idempotencyKey?, note? }`
**Result**: `{ paymentId, receiptHtml, generatedAt }`
