# FeeMatch Ops — Accessibility Report

**Testing method:** Automated scan using @axe-core/playwright with Playwright chromium
**Date:** 2026-07-12
**Application URL:** http://localhost:3000/
**Tool:** @axe-core/playwright
**WCAG tags tested:** wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa
**Results file:** `qa/accessibility/axe-results.json`

## Summary

| Severity | Count |
|----------|-------|
| Critical | 0 |
| Serious | 0 |
| Moderate | 0 |
| Minor | 0 |

**Total scans performed:** 22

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

## Interaction State Scans (11)

| # | State | Violations | Status |
|---|-------|------------|--------|
| 12 | state-mobile-navigation-open | 0 | Clean (after fix) |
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

## Violations Found and Fixed

### Violation 1: color-contrast (serious)
- **Scan:** state-mobile-navigation-open
- **Rule:** Elements must meet minimum color contrast ratio thresholds
- **Affected selectors:**
  - `.-top-0\.5` — notification badge (bg-red-500 on white icon)
  - `.text-amber-600` — outstanding amount text on mobile
  - `.tracking-tight.font-semibold.text-\[13px\]` — "FeeMatch" wordmark on dark rail
  - `.text-white\/30` — navigation group labels on dark rail
- **Fixes applied:**
  1. Changed `bg-red-500` to `bg-red-600` on notification badge (notifications-bell.tsx)
  2. Changed `text-amber-600` to `text-amber-700` on outstanding amount (overview.tsx)
  3. Added explicit `text-white` color to "FeeMatch" wordmark when on dark background (logo.tsx)
  4. Changed `text-white/30` to `text-white/50` on navigation group labels (app-shell.tsx)
  5. Changed `rgba(255,255,255,0.25)` to `rgba(255,255,255,0.5)` on source-of-truth note (app-shell.tsx)
- **Retest result:** 0 violations

## Conclusion

The automated axe scan found **zero violations** across all 11 routes and 11 interaction states (22 total scans). One serious color-contrast violation was found in the initial scan and has been fixed. The final retest confirms zero critical, serious, moderate, and minor violations.
