# Fee Ledger Correction Report

**Date:** 2026-07-14
**Scope:** Financial-correctness fix for Fee Ledger closing-balance calculation.

## Previous Incorrect Formula

The Fee Ledger calculated the closing balance **without including the opening balance**:

```
closing = amount - discount - scholarship - waiver - paidAmount + refundAmount
```

This meant that when a student had a carried-forward credit (negative opening balance), the credit was silently dropped. For example:

- Opening: −₹1,500 (credit from prior overpayment)
- Charge: ₹6,000
- Allocation: ₹6,000
- **Old closing: ₹0** (wrong — the credit disappeared)

The old formula also displayed the raw numeric value without explaining whether a negative balance was a credit or a debt, and the "Total Due" KPI card showed ₹85,500 (the remaining outstanding) mislabelled as "Total Due" (which should be the gross charge sum of ₹2,28,000).

## Correct Formula

```
closing = opening
        + charges
        - discounts
        - waivers
        - payment allocations
        + refunds
```

The "credit" column is **informational only** — it shows the overpayment portion of the allocation (allocation above the net charge). It is NOT subtracted separately because the allocation already includes it. Subtracting both allocation and credit would double-count the overpayment.

### Worked Example (Case C — existing credit carried forward)

```
opening  = −₹1,500  (credit)
charge   =  ₹6,000
discount =  ₹0
waiver   =  ₹0
alloc    =  ₹6,000
refund   =  ₹0
─────────────────────────
closing  = −₹1,500 + ₹6,000 − ₹0 − ₹0 − ₹6,000 + ₹0
         = −₹1,500  (credit preserved ✓)
```

### Worked Example (Case G — overpayment creates credit)

```
opening  =  ₹0
charge   =  ₹6,000
alloc    =  ₹7,500
credit   =  ₹1,500  (display only — NOT subtracted)
─────────────────────────
closing  =  ₹0 + ₹6,000 − ₹0 − ₹0 − ₹7,500 + ₹0
         = −₹1,500  (credit created ✓)
```

## Display Convention

| Balance | Display | Color |
|---------|---------|-------|
| Positive | "Outstanding ₹X" | red-700 |
| Zero | "Settled" | muted |
| Negative | "Credit ₹X" (absolute value) | emerald-700 |

A tooltip on each closing-balance cell explains: "Positive = outstanding owed. Negative = credit held for student."

A convention note above the table reads: "Positive balances are outstanding amounts owed by the student. Negative balances are credits held for the student. Closing = Opening + Charges − Discounts − Waivers − Allocations + Refunds."

## KPI Card Corrections

| Old label | Old value | New label | New value |
|-----------|-----------|-----------|-----------|
| Total Due | ₹85,500 (remaining outstanding) | **Outstanding Balance** | ₹85,500 |
| Total Collected | ₹1,44,000 | **Total Collected** | ₹1,44,000 |
| Overdue Amount | ₹36,000 | **Outstanding Balance** (hint includes overdue) | ₹85,500 |
| Waived / Refunded | ₹0 | **Student Credit** | ₹1,500 |

Added new cards: **Total Charges** (₹2,28,000), **Discounts & Waivers**, **Refunds**.

## Test Cases (10/10 pass)

| # | Case | Opening | Charge | Discount | Waiver | Allocation | Credit | Refund | Expected Closing | Result |
|---|------|---------|--------|----------|--------|------------|--------|--------|-------------------|--------|
| A | Fully paid | 0 | 6000 | 0 | 0 | 6000 | 0 | 0 | 0 (Settled) | ✓ |
| B | Partially paid | 0 | 6000 | 0 | 0 | 4000 | 0 | 0 | 2000 (Outstanding) | ✓ |
| C | Existing credit | −1500 | 6000 | 0 | 0 | 6000 | 0 | 0 | −1500 (Credit) | ✓ |
| D | Discount | 0 | 6000 | 1000 | 0 | 5000 | 0 | 0 | 0 (Settled) | ✓ |
| E | Waiver settles | 2000 | 0 | 0 | 2000 | 0 | 0 | 0 | 0 (Settled) | ✓ |
| F | Refund after full payment | 0 | 6000 | 0 | 0 | 6000 | 0 | 1000 | 1000 (Outstanding) | ✓ |
| G | Overpayment creates credit | 0 | 6000 | 0 | 0 | 7500 | 1500 | 0 | −1500 (Credit) | ✓ |
| — | Opening regression check | −1500 vs 0 | 6000 | 0 | 0 | 6000 | 0 | 0 | −1500 vs 0 (differs ✓) | ✓ |
| — | Chained opening i1 | 0 | 6000 | 0 | 0 | 7500 | 1500 | 0 | −1500 | ✓ |
| — | Chained opening i2 | −1500 | 6000 | 0 | 0 | 6000 | 0 | 0 | −1500 (preserved) | ✓ |

## Screens Aligned

The same credit and balance logic now appears consistently in:

1. **Fee Ledger** — corrected closing formula, Outstanding/Settled/Credit labels, convention tooltip, KPI cards renamed.
2. **Student Account** — already showed "Credit Balance" tile + overpayment explanation panel (unchanged, verified consistent).
3. **Overview** — reconciliation breakdown panel shows Allocated / Credit Balance / Matched-unallocated / Unresolved buckets (unchanged, verified consistent).
4. **Reconciliation allocation dialog** — enhanced to show current outstanding, new outstanding, and unallocated/credit amounts.
5. **Payments** — allocated/unallocated columns (unchanged, verified consistent).
6. **Reports** — uses the same fee-instance data (unchanged).

## Files Changed

1. `src/lib/ledger.ts` (new) — shared, tested ledger calculation module with `computeLedgerRow`, `computeOpeningBalances`, `closingBalanceLabel`.
2. `src/components/views/fee-ledger.tsx` — uses shared module, corrected closing formula (includes opening), renamed KPI labels ("Outstanding Balance" not "Total Due"), added Outstanding/Settled/Credit display labels with tooltips, added convention note.
3. `src/components/views/reconciliation.tsx` — split dialog shows current/new outstanding + unallocated/credit; mobile auto-select fix (only auto-select on desktop); CSS fix for mobile layout (desktop panel `hidden` removed from mobile DOM via `lg:grid`); MatchCandidatesPanel `h-full` removed to prevent zero-height collapse on mobile.
4. `scripts/test-ledger.ts` (new) — 10 unit tests for the ledger formula.

## Remaining Limitation

The mobile reconciliation workflow's "Suggested Matches" panel can still collapse to zero height in some viewport/scroll configurations due to nested flex containers. The fix (removing `h-full` from the panel and its loading/empty states) resolves the common case, but a more thorough mobile-layout refactor would make this fully robust. This does not affect the financial calculations — only the mobile screenshot capture required the CSS fix.
