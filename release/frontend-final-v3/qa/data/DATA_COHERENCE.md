# FeeMatch Ops — Financial Invariant Report (v3)

**Date:** 2026-07-13
**Method:** API queries against live demo database

## Financial Invariant (Rule)

**Total unique payment amount = Allocated + Matched-but-unallocated (credit) + Unmatched + Refunded/reversed**

**Critical clarification:** The duplicate payment reference (₹6,000) is **excluded** from financial totals. It is shown in the operational status table as a duplicate flag, but it is NOT added to the unique-payment total. This avoids double-counting the same money.

## Explicit Values

| Metric | Amount |
|--------|--------|
| **Unique payment total** | **₹1,89,000** |
| **Allocated** | **₹1,44,000** |
| **Matched but unallocated / credit** | **₹6,000** |
| **Unmatched** | **₹39,000** |
| **Refunded or reversed** | **₹0** |
| **Duplicate reference amount** | **₹6,000** |
| **Duplicate amount included in financial totals** | **₹0** |

## Why Duplicates Are Excluded from Financial Totals

Duplicate references are **operational exceptions**, not new money. When the same UTR appears twice in the system (e.g., a bank statement was re-imported), both rows are shown in the Payments view so the operator can investigate. However, the duplicate row is explicitly excluded from the financial total because the underlying bank transaction was already counted via the original matched payment.

The duplicate row is visually de-emphasized in the Payments view (muted row, "Duplicate — excluded from totals" badge). The financial totals only count the original matched payment once.

## Invariant Check

✓ **PASS** — Sum of unique components (₹1,89,000) equals total unique payment amount (₹1,89,000). The duplicate reference amount (₹6,000) is intentionally excluded from the financial total to avoid double-counting.

## A. Unique payment amount breakdown (financial total)

| Component | Amount | Counted in financial total? |
|-----------|--------|-----------------------------|
| Matched and allocated (to fee instances) | ₹1,44,000 | Yes |
| Matched but unallocated (credit balance) | ₹6,000 | Yes (₹5,000 allocated + ₹1,000 credit) |
| Unmatched (awaiting reconciliation) | ₹39,000 | Yes |
| Refunded or reversed | ₹0 | — |
| **Sum (unique)** | **₹1,89,000** | **Yes** |

## B. Duplicate reference amount (operational exception — NOT a financial total)

| Component | Amount | Counted in financial total? |
|-----------|--------|-----------------------------|
| Duplicate payment reference flagged for review | ₹6,000 | **No** |
| — of which already represented in matched/allocated above | ₹6,000 | (already counted) |
| — incremental amount added to financial totals | **₹0** | **No** |

## Operational Status Table

| Status | Count | Amount | Counted in financial total? |
|--------|-------|--------|-----------------------------|
| Matched | 22 | ₹1,44,000 | Yes |
| Matched (overpaid, credit) | 1 | ₹6,000 | Yes (₹5,000 allocated, ₹1,000 credit) |
| Unmatched | 1 | ₹6,000 | Yes |
| Unresolved | 5 | ₹33,000 | Yes |
| Refund | 1 | — | — |
| **Subtotal (unique)** | **30** | **₹1,89,000** | **Yes** |
| Duplicate reference flag | 1 | ₹6,000 | **No** — already represented above |

**Why the status table does NOT visually sum to ₹1,95,000 without explanation:**

The status table shows 31 rows totaling ₹1,89,000 (unique) + ₹6,000 (duplicate flag) = ₹1,95,000 if naively summed. However, the ₹6,000 duplicate reference is NOT new money — it is a second UTR entry pointing to the same underlying bank transaction already counted in the "Matched" row. The financial total is ₹1,89,000 (unique payments only). The duplicate flag is shown in the table so operators can see it needs investigation, but it is excluded from the financial total via the "Counted in financial total? = No" column.

The Payments view summary footer makes this explicit: "Showing N · Total ₹X · Allocated ₹Y · Unallocated ₹Z (excludes duplicates)".

## Duplicate Payment — Worked Example

Two UTR entries reference the same underlying bank transaction:

| UTR | Amount | Status | Counted in financial total? |
|-----|--------|--------|-----------------------------|
| ABCD1234567 (original) | ₹6,000 | Matched → Navya Sinha | Yes |
| ABCD1234567 (re-imported) | ₹6,000 | Flagged as duplicate | **No** — already counted |

## Cross-Screen Totals

| Screen | Total Due | Total Collected | Outstanding | Notes |
|--------|-----------|-----------------|-------------|-------|
| Overview | ₹2,28,000 | ₹1,44,000 | ₹84,000 | Allocated amounts only |
| Fee Ledger | ₹2,28,000 | ₹1,44,000 | ₹84,000 | Sum of fee instance `paidAmount` |
| Payments (unique) | — | ₹1,89,000 | ₹39,000 unmatched | Excludes duplicate reference |
| Payments (matched only) | — | ₹1,50,000 | — | Includes ₹6,000 credit balance |
| Reports | ₹2,28,000 | ₹1,44,000 | ₹84,000 | Allocated amounts only |

## Audit Trail

Every duplicate flag and credit balance is preserved in the audit log with before/after state, so finance teams can trace why a payment appears in the operational table but is excluded from a financial total.
