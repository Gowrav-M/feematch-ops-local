# Task ID DESIGN-B — Fee Ledger & Imports Views Redesign

## Task
Rewrite `fee-ledger.tsx` and `imports.tsx` to align with the new FeeMatch Ops design system (Stripe/Linear/Ramp aesthetic — calm, precise, trustworthy, flat, no decorative effects).

## Context Ingestion
- Read `/home/z/my-project/worklog.md` (Round 1–11 history).
- Read prior agent records: `agent-ctx/8-a-payments-students-views.md`, `agent-ctx/8-b-fee-ledger-and-imports.md`.
- Studied the new design system reference files:
  - `src/app/globals.css` — oklch color tokens, `tabular-nums` rule, `font-mono` tnum, subtle scrollbar, reduced-radius (`--radius: 0.5rem`), reduced-motion support.
  - `src/components/shared/status-badge.tsx` — semantic status map w/ icon + `size="sm"` (text-[10px], h-5).
  - `src/components/shared/kpi-card.tsx` — flat `rounded-lg border bg-card px-4 py-3`, no hover effects, tabular numerals.
  - `src/components/shared/states.tsx` — EmptyState / LoadingState / ErrorState / ShimmerSkeleton / CardSkeleton / TableSkeleton.
  - `src/components/views/overview.tsx` — REFERENCE design language (header, KPI strip, flat panels, divide-y lists, hover:bg-muted/30).
  - `src/lib/api.ts` — `api()`, `inr()`, `fmtDate()`, `fmtDateTime()`, `timeAgo()`, `statusColor()`.

## Files Modified (only the two specified — no other files touched)
1. `/home/z/my-project/src/components/views/fee-ledger.tsx`
2. `/home/z/my-project/src/components/views/imports.tsx`

## Design Decisions

### Shared patterns applied to BOTH views
- **Page header**: `text-lg font-semibold tracking-tight` + `text-xs text-muted-foreground mt-0.5`. No more `text-xl` titles.
- **Buttons**: All buttons forced to `size="sm" h-8 text-xs gap-1.5`. Form-input fields are `h-8 text-xs`.
- **Removed `Card` / `CardContent` / `CardHeader` / `CardTitle` / `CardDescription` imports** — replaced with flat `rounded-lg border bg-card` panels with `border-b` dividers between header and body.
- **Tables**:
  - Header row: `text-[10px] uppercase tracking-wider text-muted-foreground font-medium` (extracted into `TH` constant for reuse).
  - Body cells: `text-[13px]`.
  - All numeric/amount columns: `text-right tabular-nums` (right-aligned + tabular numerals via `globals.css`).
  - All ID/reference/code columns: `font-mono`.
  - Sticky header rows use `border-b` + `hover:bg-transparent` so the header itself does not get a row hover state.
  - Body row hover: `hover:bg-muted/30 transition-colors` only — NO `even:bg-muted/20` striping, NO `hover:-translate-y`, NO lift.
- **StatusBadge**: Always `size="sm"` in tables (compact, h-5, text-[10px], includes built-in icon).
- **Custom scrollbar**: `custom-scroll` class on overflow containers (defined in globals.css).
- **Tabs** (fee-ledger): `TabsList` restyled to `h-8 p-0.5 bg-muted/50` with `TabsTrigger` `text-xs gap-1.5 h-7 px-3` and `data-[state=active]:shadow-none`. Count badge uses `tabular-nums text-muted-foreground`.
- **DropdownMenu**: Label uses `text-[10px] uppercase tracking-wider text-muted-foreground`. Menu items use `text-xs`.
- **Dialogs**: All Dialog/AlertDialog contents now use `p-0 gap-0` with three flat sections separated by `border-b` / `border-t`:
  1. Header section (title + description, `px-5 py-4 border-b`)
  2. Body section (form fields, `px-5 py-4 space-y-3`)
  3. Footer section (buttons, `px-5 py-3 border-t bg-muted/20`)
- **DropdownMenu / Tooltip / ScrollArea / Tabs / Table** shadcn primitives retained — no new UI primitives created.
- **Color palette**: emerald (success), amber (warning), red (danger), blue (info/due), slate (neutral), pink (refund), purple (duplicate). NO indigo, NO blue accents for neutral states.

### Fee Ledger specifics
- **Header buttons**: Refresh (outline), New Fee Plan (outline, FileText icon), Add Fee Instance (default, BookPlus icon).
- **KPI strip**: 4 KpiCards — Total Due / Total Collected (emerald) / Overdue Amount (red) / Waived–Refunded (amber). All `tabular-nums` via KpiCard.
- **Instances tab**: filter bar (search + status select + due-date toggle + collapsible date-range), then table. Columns: Student (name + mono code) / Description (+ plan name) / Amount (right, tabular) / Paid (right, tabular, emerald if >0) / Disc.+Waiver (right, tabular, amber if >0) / Status (badge sm) / Due Date (icon + date) / Actions (kebab menu).
- **Plans tab**: table only (no create-from-tab). Columns: Name / Frequency (badge sm) / Amount (right, tabular) / State (active=emerald, inactive=slate) / Created (xs muted tabular).
- **Action Dialog** (waiver / refund / late_fee): AlertDialog with 3 sections divided by `border-b`/`border-t`. Body contains the amount input + a 3-column stat panel (Original / Paid / Outstanding) using `border-l` dividers and `text-[10px] uppercase tracking-wide` labels.
- **All financial logic preserved**: `outstanding = max(0, amount − paid − discount − scholarship − waiver)`. PATCH bodies for waiver / refund / late_fee unchanged. New-plan and add-instance POST bodies unchanged.

### Imports specifics
- **Header**: just Refresh button.
- **Import type cards**: 6 flat `rounded-lg border bg-card px-4 py-3.5` panels in `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3`. Each card has icon box (rounded-md bg-muted p-2 text-emerald-600) + title + description + Start-import button (or disabled w/ tooltip for screenshots). Hover: `hover:bg-muted/30 transition-colors` — NO `hover:-translate-y`, NO lift.
- **Import history table**: flat panel with header (`text-sm font-medium` + `text-[11px] text-muted-foreground mt-0.5`) + table. Columns: expand chevron / Type (capitalize) / File (mono, truncate) / Status (badge sm) / Rows (right, tabular) / Committed (right, tabular, emerald if >0) / Errors (right, tabular, red if >0) / Created (xs muted tabular) / Actions (Rollback button or —).
- **Expanded row**: `bg-muted/20 p-3`, row detail panel with stats line (`text-[11px]`, tabular numbers) + scrollable row list. Each row card uses `rounded-md border p-2` (red-tinted border/bg for errors), with `font-mono tabular-nums` row index and small status badges.
- **Rollback AlertDialog**: flat 3-section dialog. Description lists exactly what will be reversed (unchanged wording). Action button stays `bg-red-600 hover:bg-red-700 text-white`.
- **Wizard Dialog**: `max-w-3xl max-h-[90vh] p-0 gap-0 flex flex-col`.
  - Header section: title (`text-sm font-semibold`) + step description (`text-xs`) + **new clean step indicator** — 4-segment progress bar (`h-1 flex-1 rounded-full`) where past steps are `bg-emerald-500`, current is `bg-foreground`, future is `bg-muted`; below it, 4 step labels (`text-[10px] uppercase tracking-wide`) with `text-foreground font-medium` if visited, `text-muted-foreground` otherwise.
  - Body section: scrollable (`flex-1 min-h-0 overflow-auto px-5 py-4`) — step content.
  - Footer section: `border-t px-5 py-3 bg-muted/20` with Close button + contextual Back/Next/Validate/Commit/Done buttons. All buttons `h-8 text-xs`.
- **Step1 (paste)**: Demo-data button + textarea (CSV) or 2-col grid (manual payment form). Preview table for CSV uses same `text-[10px] uppercase tracking-wider` headers + `font-mono` body cells.
- **Step2 (map columns)**: 2-col grid of source-column → system-field Select pairs. Mapped required fields show a green CheckCircle2.
- **Step3 (validate)**: 3-stat strip (Total / Valid emerald / Errors red) using `rounded-md border bg-card p-3` / `border-emerald-200 bg-emerald-50/50` / `border-red-200 bg-red-50/50`. Amber warning banner if errors > 0. Emerald success banner if 0 errors. Error rows section uses `font-mono tabular-nums` row labels and red-tinted cards.
- **Step4 (commit success)**: centered. Emerald-tinted icon box (`rounded-md bg-emerald-50 p-3 border border-emerald-200` — NO decorative ring/scale, just a flat bordered panel). Title + count + history-refreshed hint.
- **CSV parser, sample CSV generators, manual-payment skip-step-2 behavior, mapping auto-init, validation, commit, rollback — ALL unchanged**.

## API contracts honored (unchanged)
- `GET /api/fee-instances?status=` / `POST /api/fee-instances` / `PATCH /api/fee-instances/{id}`
- `GET /api/fee-plans` / `POST /api/fee-plans`
- `GET /api/students` (for the add-instance student dropdown)
- `GET /api/imports` (list)
- `GET /api/imports/{id}` (with rows)
- `POST /api/imports` with `{phase:'preview',...}` and `{phase:'commit',importId}`
- `DELETE /api/imports/{id}` (rollback)

## Design-rule compliance checklist
- ✅ NO hover lift effects — zero `hover:-translate-y` in either file.
- ✅ NO decorative gradients — replaced `bg-gradient-to-r` Step4 icon container with flat `border border-emerald-200 bg-emerald-50`.
- ✅ `tabular-nums` on ALL numeric values (amounts, counts, row indices, totals).
- ✅ `font-mono` on all IDs / references / student codes / file names / UTRs / row-index labels.
- ✅ New `StatusBadge` from `@/components/shared/status-badge` used with `size="sm"` everywhere.
- ✅ Flat bordered panels (`rounded-lg border bg-card`) replace all `Card` / `CardContent` / `CardHeader` / `CardTitle` / `CardDescription` usage.
- ✅ Tables: `text-[13px]` body, `text-[10px] uppercase tracking-wider text-muted-foreground` headers.
- ✅ Page headers: `text-lg font-semibold tracking-tight` + `text-xs text-muted-foreground mt-0.5`.
- ✅ Buttons: `size="sm"`, `h-8`, `text-xs`.
- ✅ Color palette: emerald / amber / red / blue (info/due) / slate neutral / pink refund / purple duplicate. NO indigo, NO blue accents for neutral states.
- ✅ `next-themes` dark-mode variants already in StatusBadge tokens; my static badges (active/inactive, row status badges in detail panel) use `dark:` variants consistent with StatusBadge.
- ✅ Did NOT change any API calls or business logic.
- ✅ Did NOT add or remove features.
- ✅ Did NOT create new files or modify files other than the two specified.
- ✅ Kept ALL imports working — only removed `Card`/`CardContent`/`CardHeader`/`CardTitle`/`CardDescription` imports (no longer used) and the unused `LoadingState` import from `fee-ledger.tsx` (was imported but never used; same in original code).
- ✅ NO test code.
- ✅ TypeScript strict types — all existing interfaces preserved verbatim.
- ✅ `'use client'` directive retained at top of both files.

## Lint status
- `bun run lint` → **0 errors, 0 warnings** (clean).
- Initially had two `Unused eslint-disable directive` warnings (I had pre-emptively suppressed `react-hooks/set-state-in-effect` on the load effect, but the rule did not fire). Removed the unused suppressions. Final lint is fully clean.

## Dev server
- Checked `/home/z/my-project/dev.log` after edit — no compile errors, no runtime errors attributed to `fee-ledger.tsx` or `imports.tsx`. App is rendering cleanly (recent `GET / 200` responses, prisma queries flowing normally).

## Stage Summary
Both views now match the new design system established by `overview.tsx`. They use the same flat panel aesthetic, tabular numerals, mono IDs, compact StatusBadge sm, and consistent header/button typography. All financial operations (waivers, refunds, late fees, fee plan/instance creation, import wizard, history expansion, rollback) work exactly as before — only the visual presentation has changed.
