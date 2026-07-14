# FeeMatch Ops — Financial Invariants

**Date:** 2026-07-14
**Status:** Approved formula (Checkpoint 1)
**Rule:** Financial correctness is more important than automation speed.

---

## 1. Accounting Convention

| Balance | Meaning | Display | Color |
|---------|---------|---------|-------|
| **Positive** | Student owes money (outstanding) | "Outstanding ₹X" | red-700 |
| **Zero** | Fee is settled | "Settled" | muted |
| **Negative** | Student has credit (overpayment held) | "Credit ₹X" (absolute value) | emerald-700 |

**Never silently convert negative balances to zero.** A negative balance is real money the institute owes the student (or will apply to the next fee instance).

---

## 2. Closing Balance Formula

```
closing = opening
        + charges (amount + lateFee)
        - discounts
        - waivers (waiver + scholarship)
        - allocations (paidAmount)
        + refunds
```

### Variable Definitions

| Variable | Source | Notes |
|----------|--------|-------|
| `opening` | Previous fee instance's closing balance for the same student (chained chronologically by `dueDate`) | 0 for the first instance |
| `amount` | `FeeInstance.amount` | Gross charge for the fee instance |
| `lateFee` | `FeeInstance.lateFee` | Additional charge for late payment |
| `discount` | `FeeInstance.discount` | Reduction to the charge |
| `waiver` | `FeeInstance.waiver` | Waived amount (reduces charge) |
| `scholarship` | `FeeInstance.scholarship` | Scholarship reduction (treated as a waiver) |
| `paidAmount` | `FeeInstance.paidAmount` | Sum of all confirmed `PaymentAllocation` records for this instance |
| `refundAmount` | `FeeInstance.refundAmount` | Sum of all processed `Refund` records for this instance |

### Credit Is Informational Only

The "Credit" column in the ledger displays the overpayment portion of the allocation:

```
credit = max(0, paidAmount - (amount + lateFee - discount - waiver - scholarship))
```

**Credit is NOT subtracted from the closing balance.** It is already included in `paidAmount` (the allocation). Subtracting both `paidAmount` and `credit` would double-count the overpayment.

---

## 3. Worked Examples

### Case A: Fully Paid
```
opening  =  0
charge   =  6,000
discount =  0
waiver   =  0
alloc    =  6,000
refund   =  0
────────────────────
closing  =  0 + 6,000 - 0 - 0 - 6,000 + 0 = 0  →  Settled
```

### Case B: Partially Paid
```
opening  =  0
charge   =  6,000
alloc    =  4,000
────────────────────
closing  =  0 + 6,000 - 0 - 0 - 4,000 + 0 = 2,000  →  Outstanding ₹2,000
```

### Case C: Existing Credit Carried Forward
```
opening  = -1,500  (credit from prior overpayment)
charge   =  6,000
alloc    =  6,000
────────────────────
closing  = -1,500 + 6,000 - 0 - 0 - 6,000 + 0 = -1,500  →  Credit ₹1,500
```

### Case D: Discount
```
opening  =  0
charge   =  6,000
discount =  1,000
alloc    =  5,000
────────────────────
closing  =  0 + 6,000 - 1,000 - 0 - 5,000 + 0 = 0  →  Settled
```

### Case E: Waiver Settles Outstanding
```
opening  =  2,000  (outstanding from prior period)
charge   =  0
waiver   =  2,000
alloc    =  0
────────────────────
closing  =  2,000 + 0 - 0 - 2,000 - 0 + 0 = 0  →  Settled
```

### Case F: Refund After Full Payment
```
opening  =  0
charge   =  6,000
alloc    =  6,000
refund   =  1,000
────────────────────
closing  =  0 + 6,000 - 0 - 0 - 6,000 + 1,000 = 1,000  →  Outstanding ₹1,000
```

### Case G: Overpayment Creates Credit
```
opening  =  0
charge   =  6,000
alloc    =  7,500
credit   =  1,500  (display only — NOT subtracted)
────────────────────
closing  =  0 + 6,000 - 0 - 0 - 7,500 + 0 = -1,500  →  Credit ₹1,500
```

---

## 4. Financial Invariant

**The total money in the system is conserved:**

```
Total unique payment amount = Allocated + Matched-but-unallocated (credit) + Unmatched + Refunded
```

### Current Values (demo data)

| Component | Amount |
|-----------|--------|
| Total unique payment amount | ₹1,89,000 |
| Allocated (to fee instances) | ₹1,44,000 |
| Matched but unallocated (credit) | ₹6,000 |
| Unmatched (awaiting reconciliation) | ₹39,000 |
| Refunded | ₹0 |
| **Sum** | **₹1,89,000** ✓ |

**Duplicate references are excluded** from financial totals. A duplicate is a second UTR entry pointing to the same underlying bank transaction — it is surfaced as an operational exception, not new money.

---

## 5. Prohibited Mutations

The Financial Transaction Service Layer must prevent:

1. **Double allocation** — allocating the same payment amount twice to any fee instance(s). Enforced by: `SELECT ... FOR UPDATE` on the payment row inside a transaction + unique constraint on `(paymentId, feeInstanceId)`.
2. **Negative allocation values** — `PaymentAllocation.amount` must be > 0. Enforced by: check constraint + Zod validation.
3. **Allocation greater than available payment balance** — `sum(allocations) <= payment.amount`. Enforced by: service-layer check inside transaction.
4. **Accidental credit duplication** — `StudentCredit` is created once per overpayment, not per allocation. Enforced by: unique constraint on `(paymentId, studentId)` for credit records.
5. **Applying the same webhook twice** — `WebhookEvent` has a unique constraint on `(organizationId, source, eventId)`. Idempotency check before processing.
6. **Importing the same bank transaction twice** — `Payment.duplicateFingerprint` hash + unique constraint on `(organizationId, utr)`.
7. **Refunding more than the allocated amount** — `Refund.amount <= PaymentAllocation.amount - sum(existing refunds for this allocation)`. Enforced by: service-layer check.
8. **Modifying settled ledger events without reversal records** — `PaymentAllocation` is never UPDATEd or DELETEd. Reversals create a `Reversal` record that offsets the original allocation. `FeeInstance.paidAmount` is adjusted via the reversal, not by editing the allocation.

---

## 6. Transaction Safety

Every financial mutation must:

1. **Validate permissions** — `requireRole(ctx, minRole)`.
2. **Validate organisation ownership** — `payment.organizationId === ctx.organizationId`.
3. **Validate the current record state** — e.g., `payment.status === 'unmatched'` before allocation.
4. **Execute inside a database transaction** — `db.$transaction([...])` with row-level locking (`SELECT ... FOR UPDATE` on the payment row to prevent concurrent allocation).
5. **Preserve the financial invariant** — the sum of all components equals the total payment amount after the mutation.
6. **Write an immutable audit event** — `AuditEvent` with `before` and `after` state (PII-redacted).
7. **Return a deterministic result** — same input + same state → same output.
8. **Support idempotency** — accept an `idempotencyKey` and return the cached result if the same key is used again.

---

## 7. Concurrency Control

**Concurrent allocation attempt scenario:**
Two operators try to allocate the same ₹6,000 payment to two different students simultaneously.

**Prevention:**
1. Both requests enter `db.$transaction()`.
2. Both execute `SELECT * FROM payments WHERE id = ? FOR UPDATE`.
3. The first transaction acquires the row lock. The second blocks.
4. First transaction: creates allocation, updates `payment.status = 'matched'`, commits.
5. Second transaction: acquires lock, sees `payment.status = 'matched'`, throws `ConflictError('Payment already matched')`, rolls back.
6. The second operator sees an error: "This payment has already been matched by another user."

**Test:** A concurrent allocation attempt must not double-spend the payment balance. (Required test in Phase 9.)

---

## 8. Money Storage

- **Database:** PostgreSQL `NUMERIC(12,2)` (via Prisma `Decimal` type).
- **Application:** Prisma `Decimal` objects. Never convert to JavaScript `number` for arithmetic. Use `Decimal.add()`, `Decimal.sub()`, etc.
- **Display:** Format with `inr()` helper (Indian number format, ₹ symbol, 2 decimal places).
- **Never use JavaScript `Float`** for money. Float arithmetic introduces rounding errors that accumulate over many allocations.

---

## 9. Late Fee Handling

`FeeInstance.lateFee` is an additional charge added to the outstanding balance:

```
closing = opening + amount + lateFee - discount - waiver - scholarship - paidAmount + refundAmount
```

**Note:** The current `src/lib/ledger.ts` does NOT include `lateFee` in the closing formula. This is a known gap to be fixed in Checkpoint 3 (Financial Transaction Engine). The formula above is the correct target.

---

## 10. Credit Consumption

When a student has a credit balance (negative closing) and a new fee instance is created:

1. The new fee instance's `opening` balance is the previous instance's `closing` (which is negative).
2. The credit is automatically applied — the new charge is reduced by the carried-forward credit.
3. If the credit exceeds the new charge, the closing remains negative (credit preserved).

**Credit is never manually "consumed"** — it flows naturally through the opening-balance chain. The `StudentCredit` table tracks the source of each credit (which payment created it) for audit purposes, but the balance math is handled by the opening/closing chain.

---

## 11. Refund Handling

A refund returns money to the payer:

1. `Refund` record is created with `amount`, `reason`, `status: 'pending'`.
2. When processed: `FeeInstance.refundAmount += refund.amount` (increases the closing balance — the student owes more because money was returned).
3. `Payment.status` may transition to `refund`.
4. If the refund is reversed: `Reversal` record offsets the refund, `FeeInstance.refundAmount -= refund.amount`.

**A refund cannot exceed the allocated amount.** Enforced by the service layer.

---

## 12. Test Cases (required in Phase 9)

| # | Scenario | Expected Closing |
|---|----------|------------------|
| A | Fully paid fee | 0 (Settled) |
| B | Partial payment | > 0 (Outstanding) |
| C | Existing credit carried forward | < 0 (Credit preserved) |
| D | Discount applied | 0 (Settled with discount) |
| E | Waiver settles outstanding | 0 (Settled by waiver) |
| F | Refund after full payment | > 0 (Outstanding restored) |
| G | Overpayment creates credit | < 0 (Credit created) |
| H | Payment split across fee instances | Correct per-instance closing |
| I | Duplicate transaction detected | Duplicate excluded from totals |
| J | Webhook retry (idempotent) | No double-counting |
| K | Import retry (idempotent) | No double-counting |
| L | Refund | Outstanding increases by refund amount |
| M | Reversal | Allocation reversed, balance restored |
| N | Concurrent allocation attempt | Second attempt fails, no double-spend |
| O | Credit consumption via opening balance | Credit flows to next instance |
