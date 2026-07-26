# Checkpoint 3 — Reversals and Refunds

## Principles

1. **Never delete historical financial records.** Reversals create
   compensating entries, not deletions. The original allocation/refund/credit
   row is always preserved for audit.

2. **Every reversal creates a Reversal row** linked to the original record
   via `(originalType, originalId)`.

3. **Reversals require actor and reason.** The `reversedBy` and `reason`
   columns are populated on every Reversal row.

4. **Double reversal is prevented.** Before creating a Reversal, the command
   checks if a Reversal already exists for the same original record.

5. **Reversals are atomic.** They run inside `prisma.$transaction` with
   row-level locking and invariant checks, just like the original mutation.

## Reversal types

The `Reversal.originalType` field distinguishes:

| originalType | Original record | Created by |
|--------------|-----------------|------------|
| `allocation` | PaymentAllocation | `reverseAllocation` |
| `refund` | Refund | `reverseRefund` |
| `credit` | StudentCredit | `reverseCredit` |
| `credit_consumption` | CreditConsumption | (future: reverseCreditConsumption) |
| `match` | PaymentMatch | (reserved) |

## Refunds (`issueRefund`)

A refund records money returned to the payer. The original payment and its
allocations are preserved.

### Rules

- amount > 0
- amount cannot exceed the refundable balance:
  `refundable = min(payment.amount - processed_refunds, available_balance)`
  - We cap at the available balance so we never refund money that's
    currently allocated to a fee instance. Reverse the allocation first.
- reason is required
- rejects duplicate payments
- refund is recorded transactionally
- audit event is required

### Concurrency

Two concurrent refunds against the same payment are serialised by the
`FOR UPDATE` lock on the Payment row. The second refund sees the updated
refund total and is rejected if it would exceed the refundable balance.

**Test**: `4. simultaneous refunds` — two simultaneous ₹4,000 refunds
against a ₹6,000 payment → exactly one succeeds, the other is rejected
with `STATE_REFUND_EXCEEDED`. Total refunded = ₹4,000, never ₹8,000.

## Refund reversal (`reverseRefund`)

Reverses a previously-issued refund.

### Rules

- the refund must exist in the active organisation
- the refund must be `processed` (not already reversed)
- prevents reversing the same refund twice
- creates a Reversal row with `originalType='refund'`
- marks the Refund as `status='reversed'` (preserved for audit)
- recalculates payment status (restores based on active allocations when
  no processed refunds remain)

## Allocation reversal (`reverseAllocation`)

Reverses an allocation by creating a compensating Reversal record.

### Rules

- the allocation must exist in the active organisation
- prevents reversing the same allocation twice
- creates a Reversal row with `originalType='allocation'`
- decreases the fee instance `paidAmount`
- re-opens the fee instance status if it was `paid`
- recalculates the payment status (split if partial, unmatched if 0)
- the original PaymentAllocation row is preserved (never deleted)

**Test**: `18. allocation reversal` — reverses an allocation; fee instance
paidAmount decreases to 0; fee instance status becomes `due`; payment
status becomes `unmatched`; the original allocation row still exists.

## Credit reversal (`reverseCredit`)

Reverses the **unconsumed portion** of a StudentCredit.

### Rules

- the credit must exist in the active organisation
- the credit must be `active` (not already reversed)
- if the credit has been partially consumed, only the unconsumed portion
  is reversed
- creates a Reversal row with `originalType='credit'`
- marks the credit as `status='reversed'` (preserved for audit)
- the `consumedAmount` is preserved for audit

## Invariant preservation

Every reversal command verifies invariants before commit:

- `reverseAllocation` checks I1 (payment allocation ≤ amount) and I4
  (fee instance paidAmount = active allocations + active consumptions).
- `reverseRefund` checks I1 and I2 (refund ≤ amount).
- `reverseCredit` checks I3 (credit consumed ≤ amount).

A violation throws an `Invariant *` error which rolls back the entire
transaction.
