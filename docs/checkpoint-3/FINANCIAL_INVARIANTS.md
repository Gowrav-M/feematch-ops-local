# Checkpoint 3 — Financial Invariants

The financial service layer enforces seven invariants. Each is checked inside the caller's `prisma.$transaction`, immediately before the audit write and commit. A violation throws an `Invariant *` error which rolls back the entire transaction.

## I1 — Payment allocation total ≤ payment amount

**Where**: `invariants.ts → invariantPaymentAllocationWithinAmount()`
**Called by**: `allocatePayment`, `splitPayment`, `reverseAllocation`, `issueRefund`, `reverseRefund`

The sum of active (non-reversed) allocations + processed refunds against a payment must not exceed the payment's `amount`.

```
active_allocations + processed_refunds ≤ payment.amount
```

Confirmed duplicate payments are excluded (I5) — the invariant returns `null` for payments with `status='duplicate'`.

## I2 — Refund total ≤ payment amount

**Where**: `invariants.ts → invariantRefundWithinAmount()`
**Called by**: `issueRefund`, `reverseRefund`

The sum of `processed` (non-reversed) refunds must not exceed the payment's `amount`.

```
sum(refund.amount where status='processed') ≤ payment.amount
```

## I3 — Student credit consumed ≤ credit amount

**Where**: `invariants.ts → invariantCreditConsumptionWithinAmount()`
**Called by**: `createStudentCredit`, `consumeStudentCredit`, `reverseCredit`

A credit's `consumedAmount` can never exceed its `amount`. Reversed credits are excluded from the check (their `consumedAmount` is preserved for audit but the credit is no longer active).

```
credit.consumedAmount ≤ credit.amount
```

## I4 — Fee instance paidAmount = active allocations + active consumptions − reversals

**Where**: `invariants.ts → invariantFeeInstancePaidMatchesAllocations()`
**Called by**: `allocatePayment`, `splitPayment`, `reverseAllocation`, `consumeStudentCredit`

The fee instance's `paidAmount` column must equal the sum of:
- active (non-reversed) `PaymentAllocation.amount` rows for that fee instance, PLUS
- active (non-reversed) `CreditConsumption.amount` rows for that fee instance.

This catches any drift caused by legacy direct updates, and ensures credit consumption is properly reflected in the fee instance's paid amount.

```
feeInstance.paidAmount = sum(active allocations) + sum(active consumptions)
```

## I5 — Duplicate payments excluded from unique totals

**Where**: `invariantPaymentAllocationWithinAmount` returns `null` when `payment.status === 'duplicate'`

A payment marked as a confirmed duplicate is excluded from the financial totals. Its allocations (if any existed before marking) are preserved for audit but not counted.

## I6 — Every successful financial command has an audit event

**Where**: `audit.ts → writeAudit()` is the LAST write inside every command's transaction

Every financial command calls `writeAudit(tx, ctx, payload)` as the final statement before the transaction commits. If the audit write fails, the transaction rolls back — the mutation never commits without its audit event.

## I7 — No financial mutation can commit without its audit event

**Where**: Structural — `writeAudit` runs inside the same `prisma.$transaction` as the mutation

Because the audit write is inside the transaction, a failure to write the audit row causes the entire transaction (including the mutation) to roll back. There is no code path where a financial mutation commits without its audit event.

## Concurrency control

All money-mutating commands acquire `SELECT ... FOR UPDATE` row locks on the relevant Payment, FeeInstance, or StudentCredit rows at the start of the transaction. This serialises concurrent transactions against the same row:

1. T1 locks the row, reads the current balance, mutates, writes audit, commits.
2. T2 blocks on the FOR UPDATE. When T1 commits, T2 acquires the lock, re-reads the row (seeing T1's committed changes), and validates against the new balance.

For `consumeStudentCredit`, the credit is re-fetched AFTER the lock is acquired, so T2 sees T1's updated `consumedAmount`.

## Proof — concurrent allocation against ₹6,000

The concurrency test `two simultaneous ₹4,000 allocations against a ₹6,000 payment never exceed ₹6,000 total` fires two `allocatePayment` calls in parallel against the same payment. Exactly one succeeds (₹4,000 allocated), the other is rejected with `STATE_OVERALLOCATION` (only ₹2,000 remains). The total allocation is exactly ₹4,000, never ₹8,000.

The 5-way concurrency test (`5 concurrent allocations of ₹2,000 each against a ₹6,000 payment`) confirms at most 3 succeed (₹6,000 / ₹2,000 = 3), and the total allocation is exactly `successes × 2000`.
