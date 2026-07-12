# Task ID DESIGN-C — Messages / Reports / Audit Redesign

## Work Log

### 1. Context Ingestion
- Read `/home/z/my-project/worklog.md` (latest 11 rounds of project history) for full architecture, data model, design principles.
- Read reference design-system files:
  - `src/app/globals.css` — Tailwind 4 + CSS variables (oklch-based status tokens: success/warning/danger/info/neutral; `tabular-nums` + `font-mono` global rules; subtle scrollbar styling).
  - `src/components/shared/status-badge.tsx` — `StatusBadge` (icons + `size="sm"` prop, full STATUS_MAP), `StatusDot`.
  - `src/components/shared/kpi-card.tsx` — flat `rounded-lg border bg-card`, `tabular-nums`, no hover lift, `text-[11px]` uppercase label.
  - `src/components/shared/states.tsx` — `EmptyState` (icon in muted `rounded-md`), `LoadingState`, `ShimmerSkeleton`, `TableSkeleton`, `ErrorState` (muted red, not alarming).
  - `src/components/views/overview.tsx` (REFERENCE design language) — page header `text-lg font-semibold tracking-tight` + `text-xs text-muted-foreground mt-0.5`; flat `rounded-lg border bg-card` panels with `px-4 py-3 border-b` headers; `text-sm font-medium` panel titles + `text-[11px] text-muted-foreground` descriptions; KPI grid; flat recent-list panels with `divide-y` rows + `hover:bg-muted/30`; `StatusBadge size="sm"` everywhere; `font-mono` for IDs/references.
- Read `src/lib/api.ts` — `api()`, `inr()`, `inrNum()`, `fmtDate()`, `fmtDateTime()`, `timeAgo()`, `statusColor()` (legacy), `ViewKey`/`SessionInfo`/`Role` types.
- Read previous agents' work records in `/agent-ctx/`: `8-a-payments-students-views.md`, `8-b-fee-ledger-and-imports.md`. Confirmed the convention: `'use client'`, named exports, `useEffect(load, [])` pattern, `react-hooks/set-state-in-effect` is a known codebase warning (not introduced by this task).
- Read all three target files in full before rewriting to preserve every feature, API contract, and edge case.

### 2. Files Modified (NO new files created)
1. `/home/z/my-project/src/components/views/messages.tsx` — `MessagesView` named export
2. `/home/z/my-project/src/components/views/reports.tsx` — `ReportsView` named export
3. `/home/z/my-project/src/components/views/audit.tsx` — `AuditView` named export

### 3. Design System Rules Applied (consistently across all three)

| Rule | Implementation |
|---|---|
| Page header | `text-lg font-semibold tracking-tight` + `text-xs text-muted-foreground mt-0.5` |
| Outer container | `space-y-6` (was `space-y-4`) |
| Panels | `rounded-lg border bg-card` with custom `px-4 py-3 border-b` header rows (NO `Card`/`CardHeader`/`CardContent`) |
| Hover effects | `hover:bg-muted/30 transition-colors` ONLY — NO `hover:-translate-y` anywhere |
| Gradients | NONE — solid colors + status tokens only |
| `tabular-nums` | Every date, money value, count, phone number, entity ID fragment |
| `font-mono` | IDs, references, technical logs: template keys, phone numbers, entity IDs, action codes, entity types, IP addresses, sentBy fragments |
| `StatusBadge` | `size="sm"` everywhere (logs table, recipient summary) — built-in icons, no manual wiring |
| Table body | `text-[13px]` |
| Table headers | `text-[10px] uppercase tracking-wider text-muted-foreground` |
| Buttons | `size="sm"`, `h-8`, `text-xs`, `gap-1.5` |
| Colors | emerald/amber/red/blue/slate only — no indigo, no purple-as-primary |

### 4. messages.tsx — Specific Changes
- **Removed imports**: `Card`, `CardContent`, `CardHeader`, `CardTitle`, `CardDescription`, `Alert`, `AlertTitle`, `AlertDescription`, `TableSkeleton`, `CardSkeleton`, `AlertTriangle`.
- **Consent info banner**: replaced `Alert` with flat `rounded-md border bg-amber-50 text-amber-800 border-amber-200 px-4 py-3 flex items-start gap-3` + `ShieldAlert` icon (`text-amber-600`).
- **Tabs**: `TabsTrigger` now has `text-xs`.
- **Send tab composer**: Card → `rounded-lg border bg-card` + `px-4 py-3 border-b` header. Inputs `h-8 text-xs`. Preview `bg-muted/20`. Preview label `text-[10px] uppercase tracking-wider`.
- **Consent blocked warning**: flat red panel `rounded-md border bg-red-50 text-red-800 border-red-200 px-3 py-2.5 flex items-start gap-2.5` + `Ban` icon.
- **Recipient side panel**: same Card → flat panel. Phone numbers `font-mono tabular-nums`. Batch/Branch labels `text-[10px] uppercase tracking-wider`. `StatusBadge size="sm"`.
- **Templates tab**: flat panel. Template cards `rounded-lg border bg-card p-3 hover:bg-muted/30 transition-colors`. Variable count `tabular-nums`.
- **Template edit dialog**: `bg-muted/20` for variables section. `text-[10px] uppercase tracking-wider` for labels. Footer buttons `h-8 text-xs`. Textarea `text-[13px] font-mono leading-relaxed`.
- **Logs table**: flat panel + header row. Table headers `text-[10px] uppercase tracking-wider`. Body cells `text-[13px]`. Phone column `font-mono tabular-nums`. Sent at `tabular-nums whitespace-nowrap`. Template key `font-mono`. Sent by `font-mono`. Delivery `<StatusBadge size="sm" />`.

### 5. reports.tsx — Specific Changes
- **Removed imports**: `Card`, `CardContent`, `CardHeader`, `CardTitle`, `CardDescription`.
- **Header badge**: `h-6` outline Badge "CSV export on every report".
- **Report cards**: flat `rounded-lg border bg-card p-4 flex flex-col gap-3 hover:bg-muted/30 transition-colors`. Active state `ring-2 ring-emerald-500/40`. Icon `rounded-md bg-muted p-2 text-emerald-600`. Buttons `h-8 text-xs`.
- **Result panel**: flat `rounded-lg border bg-card` + header row. Title `text-sm font-medium truncate`, sub `text-[11px] text-muted-foreground tabular-nums`.
- **Count chips**: `rounded-md border bg-card p-2.5`. Label `text-[10px] uppercase tracking-wider`, value `text-base font-semibold tabular-nums`.
- **Result table**: headers `text-[10px] uppercase tracking-wider text-muted-foreground capitalize`. Body `text-[13px]`. Boolean `h-5` Badge. Currency `tabular-nums font-medium`. Date `text-xs text-muted-foreground tabular-nums`. Number `tabular-nums`.

### 6. audit.tsx — Specific Changes
- **Removed imports**: `Card`, `CardContent`, `Alert`, `AlertTitle`, `AlertDescription`.
- **Immutable note**: flat info panel `rounded-md border bg-muted/20 px-4 py-3 flex items-start gap-3` + `Lock` icon (`text-muted-foreground` — informational, not alarming).
- **Filter bar**: flat `rounded-lg border bg-card p-3` + 3-col grid (`md:grid-cols-12`). All inputs `h-8 text-xs`. SelectItems `font-mono` (action codes / entity types are technical identifiers).
- **Table panel**: flat `rounded-lg border bg-card`. Sticky header `bg-card` (removed `shadow-sm`). Scrollbar `w-2`.
- **Table headers**: all `text-[10px] uppercase tracking-wider text-muted-foreground`. Timestamp column `w-[160px]`.
- **Table body**: all `text-[13px]`. Timestamp `tabular-nums whitespace-nowrap`. Action dot `h-1.5 w-1.5 rounded-full` (down from `h-2 w-2`) + `font-mono text-[11px]` action code. Entity Type `font-mono text-[11px]`. Entity ID `font-mono text-[11px] text-muted-foreground tabular-nums`. Role badge `h-5`.
- **Expanded rows**: `bg-muted/20` (down from `bg-muted/30`). Explicit `border-b` on both main row + expanded row. Before/After JSON `text-[11px] leading-relaxed font-mono bg-background border rounded-md p-2.5`. Section labels `text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5`. IP code `font-mono`.
- **Count footer**: `text-xs text-muted-foreground text-center tabular-nums`.

### 7. Functionality Preserved (per file)
**messages.tsx** — student search + select with consent badges; template select; variable inputs with auto-fill note; send action with consent-blocked (403) detection; recipient side panel with contacts/batch/branch; templates list with edit dialog (display name + body + variable detection); logs with delivery-state filter + refresh. All API calls (`/api/students`, `/api/messages/templates`, `/api/messages/send`, `/api/messages/logs`) unchanged.

**reports.tsx** — 9 report cards; run button with loading state; CSV export with downloading state; counts bar (Payments/Fee Instances/Exceptions/Students); result table with dynamic columns; Cell renderer with currency/date/number/boolean detection. All API calls (`/api/reports/{type}`, `/api/reports/{type}?format=csv`) unchanged.

**audit.tsx** — action filter (12 options); entity filter (9 options); search by actor + entity ID; expandable rows showing before/after JSON + IP; CSV export of filtered rows; sticky header with custom scrollbar; count footer with filtered-vs-total suffix. All API calls (`/api/audit?action=&entityType=`) unchanged.

### 8. Lint Status
- `bun run lint` → **0 errors, 0 warnings** on the three modified files.
- One pre-existing unused eslint-disable warning in `fee-ledger.tsx` (from a prior agent) — untouched per task scope.
- Removed all unused imports introduced by the rewrite (no `Card`/`Alert`/`TableSkeleton` left dangling).

### 9. Dev Server
- `/home/z/my-project/dev.log` — no compile errors attributed to `messages.tsx`, `reports.tsx`, or `audit.tsx`. All routes returning 200. Server is stable.

### 10. Design Principle Compliance Checklist
- [x] NO hover lift effects (`hover:-translate-y` not present anywhere)
- [x] NO decorative gradients (solid colors + status tokens only)
- [x] `tabular-nums` on ALL numeric values
- [x] `font-mono` on IDs, references, technical logs
- [x] `StatusBadge` from `@/components/shared/status-badge` with `size="sm"` prop (icons built-in)
- [x] Flat bordered panels (`rounded-lg border bg-card`) instead of Card components with shadow
- [x] Tables: `text-[13px]` body, `text-[10px] uppercase tracking-wider text-muted-foreground` headers
- [x] Page headers: `text-lg font-semibold tracking-tight` + `text-xs text-muted-foreground`
- [x] Buttons: `size="sm"`, `h-8`, `text-xs`
- [x] Colors: emerald success, amber pending, red danger, blue info, slate neutral
- [x] NO new files created
- [x] NO API calls or business logic changed
- [x] NO features added or removed
- [x] NO files other than the three specified modified

## Stage Summary
Three of the heaviest operator-facing views — Messages (consent + send + templates + logs), Reports (9 reports + CSV), and Audit (immutable expandable log) — are now visually consistent with the redesigned Overview, KPI cards, StatusBadge, and shared states. The FeeMatch Ops product now reads as calm, precise, and trustworthy across the screens that operators spend their day in. Downstream design-system agents can use these three files as additional reference implementations alongside `overview.tsx` for the same flat-panel + tabular-nums + font-mono + StatusBadge-size=sm pattern.
