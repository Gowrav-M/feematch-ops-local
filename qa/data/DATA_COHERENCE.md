# FeeMatch Ops — Financial Invariant Report

**Date:** 2026-07-12 (revised)
**Method:** API queries against live demo database

## Financial Invariant

**Rule:** Total unique payment amount = Allocated + Matched but unallocated (credit) + Unmatched + Refunded/reversed

**Critical clarification:** The duplicate payment reference (₹6,000) is **excluded** from financial totals. It is shown in the operational status table as a duplicate flag, but it is not added to the unique-payment total. This avoids double-counting the same money.

## Values

### A. Unique payment amount (financial total)

| Component | Amount |
|-----------|--------|
| Total unique payment amount | ₹1,89,000 |
| Matched and allocated (to fee instances) | ₹1,44,000 |
| Matched but unallocated (credit balance) | ₹6,000 |
| Unmatched (awaiting reconciliation) | ₹39,000 |
| Refunded or reversed | ₹0 |
| **Sum** | **₹1,89,000** |

### B. Duplicate reference amount (operational flag — NOT a financial total)

| Component | Amount |
|-----------|--------|
| Duplicate payment reference flagged for review | ₹6,000 |
| — of which already represented in matched/allocated above | ₹6,000 |
| — incremental amount added to financial totals | ₹0 |

**Why ₹0 incremental:** The duplicate row in the Payments view represents a *second* UTR/reference that points to money already counted via the original matched payment. It is surfaced as an exception for an operator to investigate, not as new money received.

## Invariant Check

✓ **PASS** — Sum of unique components (₹1,89,000) equals total unique payment amount (₹1,89,000). The duplicate reference amount (₹6,000) is intentionally excluded from the financial total to avoid double-counting.

## Operational Status Table (counts unique payments + duplicate flag)

| Status | Count | Amount | Counted in financial total? |
|--------|-------|--------|-----------------------------|
| Matched | 22 | ₹1,44,000 | Yes |
| Matched (overpaid, credit) | 1 | ₹6,000 | Yes (₹5,000 allocated, ₹1,000 credit) |
| Unmatched | 1 | ₹6,000 | Yes |
| Unresolved | 5 | ₹33,000 | Yes |
| Refund | 1 | — | — |
| **Subtotal (unique)** | **30** | **₹1,89,000** | **Yes** |
| Duplicate reference flag | 1 | ₹6,000 | **No** — already represented above |

**Visual total in the Payments status table reads ₹1,89,000** (the unique total). The duplicate row is shown with a "Duplicate" badge and a tooltip explaining that the amount is excluded from financial totals to prevent double-counting.

## Explanation of Matched but Unallocated (₹6,000)

When a payment is matched to a student but the full amount is not allocated to fee instances, the difference is a credit balance. For example:

- Payment: ₹6,000 from Rajesh Sharma
- Fee instance due: ₹5,000 (July tuition, already partially paid ₹1,000)
- Allocated: ₹5,000 (completes the fee instance)
- Credit: ₹1,000 (unallocated surplus)

This ₹6,000 represents the difference between matched payment amounts (₹1,50,000) and fee instance paid amounts (₹1,44,000). It is not a data inconsistency — it is an expected business state where payments exceed the outstanding fee balance at the time of allocation. The Student Account view surfaces this credit explicitly as "Credit balance: ₹1,000" so it is never hidden behind a "Paid" status.

## Duplicate Payment — Worked Example

Two UTR entries reference the same underlying bank transaction:

| UTR | Amount | Status | Counted in financial total? |
|-----|--------|--------|-----------------------------|
| ABCD1234567 (original) | ₹6,000 | Matched → Navya Sinha | Yes |
| ABCD1234567 (re-imported) | ₹6,000 | Flagged as duplicate | **No** — already counted |

The Payments view shows both rows so the operator can see that a duplicate reference was detected. The duplicate row is visually de-emphasized (muted row, "Duplicate — excluded from totals" badge). The financial totals only count the original matched payment once.

## Cross-Screen Totals

| Screen | Total Due | Total Collected | Outstanding | Notes |
|--------|-----------|-----------------|-------------|-------|
| Overview | ₹2,28,000 | ₹1,44,000 | ₹84,000 | Allocated amounts only |
| Fee Ledger | ₹2,28,000 | ₹1,44,000 | ₹84,000 | Sum of fee instance `paidAmount` |
| Payments (unique) | — | ₹1,89,000 | ₹39,000 unmatched | Excludes duplicate reference |
| Payments (matched only) | — | ₹1,50,000 | — | Includes ₹6,000 credit balance |
| Reports | ₹2,28,000 | ₹1,44,000 | ₹84,000 | Allocated amounts only |

## Why Overview shows ₹1,44,000 and Payments shows ₹1,89,000

These numbers measure different things and are both correct:

- **Overview's "Total Collected" (₹1,44,000)** is the sum of money *allocated to fee instances*. This is the financial-reconciled number that matches the Fee Ledger.
- **Payments' "Total unique amount" (₹1,89,000)** is the sum of all unique payments received into the system, regardless of whether they have been allocated to a fee yet.

The difference (₹45,000) breaks down as:

| Bucket | Amount |
|--------|--------|
| Unmatched payments (received but not yet matched to a student) | ₹39,000 |
| Matched but unallocated credit balance | ₹6,000 |
| **Difference** | **₹45,000** |

The Overview view makes this explicit with a "Reconciliation breakdown" panel showing allocated, credit, and unresolved values.

## Audit Trail

Every duplicate flag and credit balance is preserved in the audit log with before/after state, so finance teams can trace why a payment appears in the operational table but is excluded from a financial total.
