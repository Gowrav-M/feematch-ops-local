# FeeMatch Ops — Accessibility Report (v3)

**Testing method:** Automated scan using @axe-core/playwright with Playwright chromium
**Date:** 2026-07-13
**Tool:** @axe-core/playwright
**Server:** Production (NODE_ENV=production, port 3100, .next/standalone/server.js)
**WCAG tags tested:** wcag2a, wcag2aa, wcag21a, wcag21aa
**Results file:** `qa/accessibility/axe-results.json`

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

✅ **PASS** — Every requested scan succeeded and produced zero violations of any impact level.

## Assertion Script

Run `node scripts/assert-axe.mjs qa/accessibility/axe-results.json` to verify:

```
✓ PASS  requestedScans === 23
✓ PASS  successfulScans === 23
✓ PASS  failedScans === 0
✓ PASS  summary.critical === 0
✓ PASS  summary.serious === 0
✓ PASS  summary.moderate === 0
✓ PASS  summary.minor === 0
RESULT: PASS — all assertions satisfied
```

The assertion script exits with code 1 if any check fails.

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
| 9 | route-analytics | 0 | Clean |
| 10 | route-audit | 0 | Clean |
| 11 | route-settings | 0 | Clean |

## Interaction State Scans (12)

| # | State | Violations | Status |
|---|-------|------------|--------|
| 12 | state-mobile-navigation-open | 0 | Clean |
| 13 | state-command-palette-open | 0 | Clean |
| 14 | state-reconciliation-evidence-view | 0 | Clean |
| 15 | state-candidate-explanation-expanded | 0 | Clean |
| 16 | state-allocation-confirmation-open | 0 | Clean |
| 17 | state-payment-detail-sheet | 0 | Clean |
| 18 | state-student-detail | 0 | Clean |
| 19 | state-import-mapping | 0 | Clean |
| 20 | state-import-validation-error | 0 | Clean |
| 21 | state-message-template-dialog | 0 | Clean |
| 22 | state-settings-permission-dialog | 0 | Clean |
| 23 | state-message-failure-state | 0 | Clean |

## Fixes Applied

1. **Command palette — aria-required-children (critical):** cmdk's `CommandSeparator` hard-codes `role="separator"` (not allowed inside `role="listbox"`). Fixed by removing the role attribute via ref + useEffect in `src/components/ui/command.tsx`. The listbox role is also conditionally removed when filtered count is 0.
2. **Analytics radial chart — svg-img-alt (serious):** Replaced `RadialBarChart` with an accessible `BarChart` wrapped in `role="figure"` with `aria-label`. Added a canonical `<table>` with `<caption>`.
3. **Allocation confirmation — color-contrast (serious):** `text-red-600` changed to `text-red-700` (contrast ratio ~5.9:1).

## Scan methodology

- `requestedScans = 23` (11 routes + 12 interaction states)
- `successfulScans = 23` (every scan ran AxeBuilder successfully)
- `failedScans = 0`
- Each scan uses a **fresh browser context**
- The runner exits non-zero if any scan fails OR if there are any critical/serious violations
- Scans were run against the **production server** (port 3100), not the dev server
