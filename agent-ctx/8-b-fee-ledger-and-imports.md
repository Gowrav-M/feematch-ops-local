# Task 8-b — Fee Ledger + Imports views

## Deliverables
- `/home/z/my-project/src/components/views/fee-ledger.tsx` → `FeeLedgerView`
- `/home/z/my-project/src/components/views/imports.tsx` → `ImportsView`

## Key decisions
- Followed `reconciliation.tsx` + `overview.tsx` conventions: `'use client'`, named export, `api()` helper, `inr()`, `fmtDate()`, `fmtDateTime()`, `cn()`, `toast` from sonner.
- Color palette: emerald / amber / red / slate only (NO indigo or blue).
- All financial actions (waiver, refund, late fee) AND rollbacks go through AlertDialog with `e.preventDefault()` on the action button to keep the dialog open during the async call.
- Inline `parseCsv()` handles quoted fields and `""` escapes — minimal but correct.
- Sample CSV generators use generic "Demo Student N" / "Demo Parent N" naming with relative date offsets.
- 4-step import wizard uses manual `step` state + emerald progress bar (1 of 4 → 4 of 4).

## API contracts honored
- `GET /api/fee-instances?status=` → list
- `POST /api/fee-instances` → create single instance (studentId, description, amount, dueDate, feePlanId?)
- `PATCH /api/fee-instances/{id}` → `{waiver, status:'waived'}` | `{refundAmount, status:'refunded'}` | `{lateFee}`
- `GET /api/fee-plans` / `POST /api/fee-plans` (name, frequency, amount)
- `GET /api/imports` (list), `GET /api/imports/{id}` (with rows), `POST /api/imports` (phase preview/commit), `DELETE /api/imports/{id}` (rollback)

## Lint status
- Only project-wide `react-hooks/set-state-in-effect` warning (same as every other view file).
- No new lint error classes introduced.
- Dev server compiles cleanly — no `Module not found` for either view.

## What downstream agents should know
- The action menu (waiver/refund/late_fee) is rendered as a single shared `ActionDialog` at the top level, gated by `actionDialog` state — this avoids per-row dialog mounting issues.
- For `manual_payment` imports, the wizard skips Step 2 (column mapping) entirely and constructs a single row from individual fields.
- `SYSTEM_FIELDS` and `REQUIRED_FIELDS` maps define per-type valid fields — extend these if backend adds new import types.
