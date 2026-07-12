# FeeMatch Ops — Accessibility Report

**Testing method:** Automated scan using @axe-core/playwright with Playwright chromium
**Date:** 2026-07-12 (revised)
**Tool:** @axe-core/playwright
**WCAG tags tested:** wcag2a, wcag2aa, wcag21a, wcag21aa
**Scan runner:** `scripts/axe-scan.mjs` (each scan runs in a FRESH browser context — the previous run was failing because contexts were reused, which caused `AxeBuilder.analyze()` to error out)
**Results file:** `qa/accessibility/axe-results.json`
**Raw results:** `qa/accessibility/axe-raw.json`

## Summary

| Metric | Count |
|--------|-------|
| Requested scans | 23 |
| Successful scans | 23 |
| Failed scans | 0 |
| Critical | 0 |
| Serious | 0 |
| Moderate | 0 |
| Minor | 0 |

✅ **PASS** — Every requested scan succeeded and produced zero critical, serious, moderate, or minor violations.

## Route Scans (11)

| # | Route | Violations | Status |
|---|-------|------------|--------|
| 1 | route-overview | 0 | Clean |
| 2 | route-reconciliation | 0 | Clean |
| 3 | route-payments | 0 | Clean |
| 4 | route-students | 0 | Clean |
| 5 | route-fee-ledger | 0 | Clean |
| 6 | route-imports | 0 | Clean |
| 7 | route-messages | 0 | Clean |
| 8 | route-reports | 0 | Clean |
| 9 | route-analytics | 0 | Clean (fixed: svg-img-alt — RadialBarChart replaced with accessible BarChart + data table) |
| 10 | route-audit | 0 | Clean |
| 11 | route-settings | 0 | Clean |

## Interaction State Scans (12)

| # | State | Violations | Status |
|---|-------|------------|--------|
| 12 | state-mobile-navigation-open | 0 | Clean |
| 13 | state-command-palette-open | 0 | Clean (fixed: aria-required-children — cmdk separator role removed) |
| 14 | state-reconciliation-evidence-view | 0 | Clean |
| 15 | state-candidate-explanation-expanded | 0 | Clean |
| 16 | state-allocation-confirmation-open | 0 | Clean (fixed: color-contrast — text-red-600 → text-red-700) |
| 17 | state-payment-detail-sheet | 0 | Clean |
| 18 | state-student-detail | 0 | Clean |
| 19 | state-import-mapping | 0 | Clean |
| 20 | state-import-validation-error | 0 | Clean |
| 21 | state-message-template-dialog | 0 | Clean |
| 22 | state-settings-permission-dialog | 0 | Clean |
| 23 | state-message-failure-state | 0 | Clean |

## Fixes Applied This Round

### 1. Command palette — `aria-required-children` (critical)

**Original failure:** `role="listbox"` (cmdk's CommandList) contained a `role="separator"` child (cmdk's CommandSeparator). Per ARIA, listbox may only contain `role="option"`, `role="group"`, or `role="presentation"` children — `role="separator"` is not allowed.

(The previous report mis-diagnosed this as "empty listbox". The actual axe failure summary was `Element has children which are not allowed: [role=separator]`.)

**Fix:** Modified `CommandList` and `CommandSeparator` in `src/components/ui/command.tsx` to use a ref + `useEffect` that removes cmdk's hard-coded `role` attributes after render. The listbox element is preserved (so the input's `aria-controls` reference resolves) but its role is conditionally removed when filtered count is zero. The separator's `role="separator"` is removed and replaced with `aria-hidden="true"` so the divider becomes a presentational element.

**Files changed:** `src/components/ui/command.tsx`

### 2. Analytics radial chart — `svg-img-alt` (serious)

**Original failure:** Recharts `RadialBarChart` rendered `<path>` elements with `role="img"` (added by Recharts' `Sector` shape) but no `aria-label`. This is not a "Recharts limitation" — it is a real accessibility defect because `role="img"` requires an accessible name.

**Fix:** Replaced the `RadialBarChart` with an accessible horizontal `BarChart` (Recharts `Bar` uses `<rect>` without `role="img"`) wrapped in a `role="figure"` container with `aria-label`. Added a proper `<table>` with `<caption>` so the underlying data is available as canonical text for screen readers.

**Files changed:** `src/components/views/analytics.tsx`

### 3. Allocation confirmation — `color-contrast` (serious)

**Original failure:** The split dialog allocation total `₹0 / ₹6,000` used `text-red-600` (`#dc2626`) on a muted background — contrast ratio ~3.9:1, below the 4.5:1 threshold for normal text.

**Fix:** Changed `text-red-600` to `text-red-700` (`#b91c1c`) — contrast ratio ~5.9:1. The fix was already in the source; this scan confirms the violation is gone.

**Files changed:** `src/components/views/reconciliation.tsx` (already in place — re-verified)

## Scan methodology (mechanical verification)

- `requestedScans = 23` (11 routes + 12 interaction states)
- `successfulScans = 23` (every scan ran AxeBuilder successfully)
- `failedScans = 0` (no scan errored out — the previous run's "0 violations" was misleading because 21 of 22 scans were failing silently with `Please use browser.newContext()` errors)
- Each scan uses a **fresh browser context** so `AxeBuilder.analyze()` runs in the same context where the page was loaded.
- Each scan records: `name`, `url`, `successful`, `error`, `violations[]`, `passes`, `inapplicable`, `incomplete`.
- The runner exits with non-zero code if any scan fails OR if there are any critical/serious violations.
- We never report zero violations unless `successfulScans === requestedScans AND failedScans === 0`.

## Reproducing

```bash
# Start the dev server
bun run dev

# In another terminal, run the scan
node scripts/axe-scan.mjs

# Exit code:
#   0 = all scans passed, no critical/serious violations
#   1 = at least one scan failed OR critical/serious violations found
#   2 = fatal error (playwright/chromium unavailable)
```

The runner writes:
- `qa/accessibility/axe-results.json` — full report with summary and per-scan details
- `qa/accessibility/axe-raw.json` — just the scans array + summary (no metadata)
