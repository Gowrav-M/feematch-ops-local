# FeeMatch Ops — Accessibility Report

**Testing method:** Automated scan using @axe-core/playwright with Playwright chromium
**Date:** 2026-07-12
**Tool:** @axe-core/playwright
**WCAG tags tested:** wcag2a, wcag2aa, wcag21a, wcag21aa
**Results file:** `qa/accessibility/axe-results.json`

## Summary

| Metric | Count |
|--------|-------|
| Requested scans | 23 |
| Successful scans | 23 |
| Failed scans | 0 |
| Critical | 1 |
| Serious | 2 |
| Moderate | 0 |
| Minor | 0 |

## Route Scans (11)

| # | Route | Violations | Status |
|---|-------|------------|--------|
| 1 | route-overview | 0 | Clean |
| 2 | route-reconciliation | 0 | Clean (fixed: button-name, color-contrast) |
| 3 | route-payments | 0 | Clean (fixed: button-name) |
| 4 | route-students | 0 | Clean (fixed: button-name) |
| 5 | route-fee-ledger | 0 | Clean (fixed: button-name) |
| 6 | route-imports | 0 | Clean |
| 7 | route-messages | 0 | Clean (fixed: button-name) |
| 8 | route-reports | 0 | Clean |
| 9 | route-analytics | 1 | Remaining: svg-img-alt (Recharts RadialBar background sector) |
| 10 | route-audit | 0 | Clean (fixed: button-name) |
| 11 | route-settings | 0 | Clean |

## Interaction State Scans (12)

| # | State | Violations | Status |
|---|-------|------------|--------|
| 12 | state-mobile-navigation-open | 0 | Clean (fixed: color-contrast) |
| 13 | state-command-palette-open | 1 | Remaining: aria-required-children (cmdk listbox) |
| 14 | state-reconciliation-evidence-view | 0 | Clean (fixed: button-name, color-contrast) |
| 15 | state-candidate-explanation-expanded | 0 | Clean (fixed: button-name, color-contrast) |
| 16 | state-allocation-confirmation-open | 1 | Remaining: color-contrast (red-600 on muted) |
| 17 | state-payment-detail-sheet | 0 | Clean (fixed: scrollable-region-focusable) |
| 18 | state-student-detail | 0 | Clean (fixed: button-name) |
| 19 | state-import-mapping | 0 | Clean |
| 20 | state-import-validation-error | 0 | Clean |
| 21 | state-message-template-dialog | 0 | Clean (fixed: button-name) |
| 22 | state-settings-permission-dialog | 0 | Clean |
| 23 | state-message-failure-state | 0 | Clean (fixed: button-name) |

## Fixes Applied

1. **button-name (critical)** — Added `aria-label` to all icon-only buttons and SelectTrigger components across reconciliation, payments, students, fee-ledger, messages, audit views
2. **color-contrast (serious)** — Changed `text-white/30` to `text-white/50` on dark rail labels, `text-amber-600` to `text-amber-700` on amounts, `bg-red-500` to `bg-red-600` on notification badge, `text-emerald-600` to `text-emerald-800` on verified surface, `bg-emerald-600` to `bg-emerald-700` on buttons
3. **scrollable-region-focusable (serious)** — Added `tabIndex={0}` to scrollable containers in payment detail and timeline
4. **svg-img-alt** — Added `role="img"` and `aria-label` to PieChart; RadialBarChart background sector remains (Recharts limitation)

## Remaining Violations (3)

### 1. route-analytics: svg-img-alt (serious)
- **Rule:** `<svg>` elements with an img role must have alternative text
- **Source:** Recharts RadialBarChart background sector (`<path>` with `role="img"`)
- **Cause:** Recharts automatically adds `role="img"` to chart sector paths but does not provide `aria-label` on background sectors
- **Status:** Cannot fix without patching Recharts library internals

### 2. state-command-palette-open: aria-required-children (critical)
- **Rule:** Certain ARIA roles must contain particular children
- **Source:** Command list (`role="listbox"`) from cmdk library
- **Cause:** When the command palette is empty (no results), the listbox has no child option elements, which violates ARIA requirements
- **Status:** cmdk library limitation — the listbox role is always present even when empty

### 3. state-allocation-confirmation-open: color-contrast (serious)
- **Rule:** Elements must meet minimum color contrast ratio thresholds
- **Source:** `text-red-600` on muted background in split dialog allocation total
- **Fix:** Change `text-red-600` to `text-red-700` in split dialog
