# Checkpoint 3 — Credit Model

## Overview

Student credit is modelled as an **auditable financial record**, not a silent
balance field. Every credit lifecycle event creates a database row that is
preserved for audit (never deleted).

## Tables

### StudentCredit

The top-level credit record. Fixed at creation; consumption is tracked in
`consumedAmount` (updated by `consumeStudentCredit`).

| Column | Type | Purpose |
|--------|------|---------|
| `id` | TEXT | Primary key |
| `organizationId` | TEXT | Tenant boundary |
| `studentId` | TEXT | Student receiving the credit |
| `paymentId` | TEXT? | Source payment (if credit originated from a payment surplus) |
| `amount` | Decimal(12,2) | Total credit amount (fixed at creation) |
| `consumedAmount` | Decimal(12,2) | Running total consumed (default 0) |
| `status` | TEXT | `active` \| `consumed` \| `reversed` |
| `source` | TEXT | `overpayment` \| `adjustment` \| `reversal` |
| `note` | TEXT? | Free-form note |
| `createdAt` | TIMESTAMP | |
| `updatedAt` | TIMESTAMP | |

### CreditConsumption

The auditable record of each credit consumption. Each row links a
StudentCredit to a FeeInstance and records the amount consumed. This is
NOT just a silent bump of `StudentCredit.consumedAmount` — every
consumption is a separate row that can be reversed independently.

| Column | Type | Purpose |
|--------|------|---------|
| `id` | TEXT | Primary key |
| `organizationId` | TEXT | Tenant boundary |
| `creditId` | TEXT | FK → StudentCredit |
| `studentId` | TEXT | FK → Student |
| `feeInstanceId` | TEXT | FK → FeeInstance |
| `amount` | Decimal(12,2) | Amount consumed |
| `note` | TEXT? | Free-form note |
| `consumedBy` | TEXT? | User ID |
| `createdAt` | TIMESTAMP | |

### Reversal (originalType='credit' or 'credit_consumption')

Compensating records for credit reversals and consumption reversals.

## Lifecycle

### 1. Creation (`createStudentCredit`)

A credit is explicitly created from:
- **overpayment**: a payment surplus (e.g. student paid ₹7,000 for a ₹5,000 fee → ₹2,000 credit)
- **adjustment**: a manual financial adjustment (no source payment)
- **reversal**: reversal of a previous consumption (the credit is reactivated)

The credit starts with `status='active'`, `consumedAmount=0`.

### 2. Consumption (`consumeStudentCredit`)

Applies part (or all) of a credit to a fee instance:

1. Row-lock the StudentCredit (`SELECT ... FOR UPDATE`).
2. Re-fetch the credit after the lock to see the latest `consumedAmount`.
3. Verify the credit is `active` (not consumed/reversed).
4. Verify the consumption amount does not exceed the available balance.
5. Verify the fee instance is open and the amount does not exceed its open balance.
6. Create a `CreditConsumption` row (the auditable record).
7. Update `StudentCredit.consumedAmount` and `status` (→ `consumed` if fully consumed).
8. Update `FeeInstance.paidAmount` and `status`.
9. Write an audit event.
10. Verify invariants (I3 + I4).

**Partial consumption**: leaves `status='active'` with `consumedAmount < amount`.
**Full consumption**: sets `status='consumed'` with `consumedAmount = amount`.

### 3. Reversal (`reverseCredit`)

Reverses the **unconsumed portion** of a credit:

1. Row-lock the StudentCredit.
2. Verify the credit is `active` (not already reversed).
3. Compute the available (unconsumed) balance.
4. If the credit has been partially consumed, only the unconsumed portion is reversed.
5. Create a `Reversal` row with `originalType='credit'`.
6. Mark the credit as `status='reversed'`.
7. The `consumedAmount` is preserved for audit.

## Why CreditConsumption exists

The schema originally only had `StudentCredit.consumedAmount` as a running
total. This was insufficient because:

1. **No audit trail**: a silent bump of `consumedAmount` doesn't record
   which fee instance the credit was applied to, when, or by whom.
2. **No reversibility**: reversing a single consumption (without reversing
   the whole credit) requires a row to reverse.
3. **Invariant verification**: I4 checks that `feeInstance.paidAmount`
   equals the sum of active allocations + active consumptions. Without
   `CreditConsumption` rows, we couldn't verify this.

The `CreditConsumption` table solves all three: each consumption is a
first-class auditable record, individually reversible via
`Reversal(originalType='credit_consumption')`, and counted in the I4
invariant check.

## Concurrency

Two concurrent consumptions against the same credit are serialised by the
`SELECT ... FOR UPDATE` lock on the StudentCredit row. The second
consumption re-fetches the credit after acquiring the lock, sees the
first consumption's updated `consumedAmount`, and is rejected if it would
exceed the available balance.

**Test**: `3. simultaneous credit consumption` — two simultaneous ₹4,000
consumptions against a ₹5,000 credit → exactly one succeeds, the other is
rejected with `STATE_INSUFFICIENT_BALANCE`. `consumedAmount` = ₹4,000,
never ₹8,000.

## Relationship to PaymentAllocation

Credit consumption does NOT create a `PaymentAllocation` row. The
`PaymentAllocation` table is for payment→fee-instance allocations only.
Credit→fee-instance applications use `CreditConsumption` rows. This
separation keeps the two allocation types distinct in the audit trail and
invariant checks.
