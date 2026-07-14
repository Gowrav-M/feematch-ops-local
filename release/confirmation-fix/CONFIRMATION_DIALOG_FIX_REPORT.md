# Confirmation Dialog Final Fix — Report

**Date:** 2026-07-14

## Problem

The Reconciliation allocation confirmation dialog (SplitDialog) had several issues:

1. **No real fee instance loaded**: The dialog opened with an empty allocation list — fee instances were loaded only after the user selected a student, and no instance was auto-selected.
2. **Missing required fields**: The dialog did not show payment reference (UTR), verification source, current outstanding balance, or new outstanding balance after allocation.
3. **No empty state**: If the selected student had no open fee instances, the dialog showed an incomplete form instead of a clear message.
4. **Button label**: The button said "Confirm split" instead of "Confirm allocation".
5. **Zero values hidden**: Zero remaining unallocated was not displayed explicitly.
6. **Accessibility**: The checkbox and amount input lacked `aria-label` attributes, causing an axe `label` (critical) violation.

## Fix

### Data loading

When the dialog opens, the SplitDialog now:
1. Iterates through suggested students in score order.
2. For each student, loads their open fee instances via `/api/fee-instances?studentId=...`.
3. Selects the first student who has at least one open fee instance.
4. Auto-selects the first open fee instance with a proposed allocation equal to `min(paymentAmount, currentOutstanding)`.
5. Opens the confirmation dialog only after these values are available.

If no suggested student has open fee instances, the dialog shows a clear empty state: "No open fee instances — This student has no open fee instances to allocate this payment to."

### Required fields displayed

The dialog now visibly shows:

| Field | Source |
|-------|--------|
| Payment reference (UTR or ID) | `payment.utr` or `payment.reference` or `paymentId` |
| Payment amount | `amount` prop |
| Verification source | Derived from `payment.screenshots`, `payment.gatewayEventId`, `payment.bankTransactionId`, `payment.type` |
| Student name | Selected from `suggestions` via Select dropdown |
| Fee instance name and month | `fi.description` (e.g., "Monthly tuition — July") |
| Allocation amount | Editable Input (auto-filled with proposed amount) |
| Current outstanding balance | `fi.amount - fi.paidAmount - fi.discount - fi.scholarship - fi.waiver` |
| New outstanding balance | `currentOutstanding - allocationAmount` |
| Remaining unallocated or credit | `paymentAmount - totalAllocated` (shown as ₹0 explicitly when zero) |
| Confirm allocation button | "Confirm allocation" (was "Confirm split") |

Zero values are displayed explicitly as ₹0 — no rows are hidden when the value is zero.

### Accessibility fix

Added `aria-label` to the checkbox (`Allocate to {description}`) and amount Input (`Allocation amount for {description}`), resolving the axe `label` critical violation.

## Files Changed

1. `src/components/views/reconciliation.tsx` — SplitDialog rewritten:
   - Added `payment` prop (passed from MatchCandidatesPanel)
   - Auto-advance through suggestions to find a student with open fee instances
   - Auto-select first open fee instance with proposed allocation
   - Display payment reference, verification source, current/new outstanding
   - Show empty state when no open fee instances
   - Button label: "Confirm allocation"
   - Remaining unallocated/credit shown explicitly (₹0 when zero)
   - `aria-label` on checkbox and amount Input

## Verification Results

| Check | Result |
|-------|--------|
| Type check | ✓ pass (0 errors) |
| Lint | ✓ pass (0 errors, 0 warnings) |
| Ledger tests | ✓ 10/10 pass |
| Production build | ✓ pass (Compiled successfully in 17.1s) |
| Axe requested | 23 |
| Axe successful | 23 |
| Axe failed | 0 |
| Axe critical | 0 |
| Axe serious | 0 |

## Screenshots

Both screenshots were captured with state assertions verifying that all required fields are visible before saving:

- `reconciliation-allocation-confirmation-final.png` (desktop 1440×900)
- `mobile-reconciliation-confirmation-final.png` (mobile 390×844)

Assertions verified on both:
- ✓ Dialog open (`[role="dialog"]`)
- ✓ "Confirm allocation" button
- ✓ "Fee instance" label
- ✓ "Current outstanding" label
- ✓ "New outstanding" label
- ✓ "Verification source" label
- ✓ "Payment reference" label

## Remaining Blockers

None.
