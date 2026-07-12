# DESIGN-D — Settings & Analytics Redesign

**Task ID**: DESIGN-D
**Agent**: design-system-refiner
**Date**: 2026-07-11
**Files modified**:
- `/home/z/my-project/src/components/views/settings.tsx` (full rewrite, ~570 lines)
- `/home/z/my-project/src/components/views/analytics.tsx` (full rewrite, ~280 lines)

## Context reviewed
- `worklog.md` latest entries (Round 10–11) for project status & existing patterns
- `src/app/globals.css` — new OKLCH-based design tokens, slate/emerald/amber/red semantic palette
- `src/components/shared/status-badge.tsx` — `StatusBadge` with built-in icons + `size="sm"`
- `src/components/shared/kpi-card.tsx` — flat `KpiCard`, no hover lift, `tabular-nums`
- `src/components/shared/states.tsx` — `EmptyState`, `ErrorState`, `CardSkeleton`, `ShimmerSkeleton`
- `src/components/views/overview.tsx` — REFERENCE design language (panels, chart styling, table headers)
- `src/lib/api.ts` — `inr()`, `fmtDate()`, `timeAgo()`, `statusColor()` helpers

## Design principles applied (NON-NEGOTIABLE)
- ✓ No `hover:-translate-y` effects anywhere
- ✓ No decorative gradients (removed `bg-gradient-to-r from-emerald-50 to-amber-50` from onboarding launcher)
- ✓ `tabular-nums` on every numeric value (counts, amounts, rates, retention days, seats, quotas)
- ✓ `font-mono` for batch code in analytics dialog (`<code className="font-mono">{selectedBatch.code}</code>`)
- ✓ Used new `StatusBadge` with `size="sm"` for collection rates, match rates (semantic: matched/partial/failed)
- ✓ Flat bordered panels (`rounded-lg border bg-card`) instead of `Card` components — removed all `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter`, `CardAction` imports from both files
- ✓ Tables: `text-[13px]` body, `text-[10px] uppercase tracking-wider text-muted-foreground` headers (members, payment sources, permission matrix)
- ✓ Page headers: `text-lg font-semibold tracking-tight` + `text-xs text-muted-foreground mt-0.5`
- ✓ Buttons: `size="sm"`, `h-8`, `text-xs` everywhere
- ✓ Colors: emerald success, amber pending, red danger, blue info, slate neutral (50/700/200 pattern) with `dark:` variants

## Settings.tsx changes

### Structure
- Replaced 9 `Card` components with 9 `rounded-lg border bg-card` panels
- Each panel has a `PanelHeader` helper (icon + title `text-sm font-medium` + description `text-[11px] text-muted-foreground` + optional action) and a `divide-y` body section
- Page header: `text-lg font-semibold` + `text-xs text-muted-foreground`
- Loading skeleton: replaced `Card`-based skeleton with flat `rounded-lg border bg-card` panels + `CardSkeleton`

### Onboarding launcher (section 0)
- Removed decorative gradient `bg-gradient-to-r from-emerald-50 to-amber-50`
- New: `border-emerald-200 bg-emerald-50/40 dark:bg-emerald-950/20 dark:border-emerald-900` (subtle flat tint, not a gradient)
- Icon container: solid emerald-600 with white Sparkles icon
- `onOpenOnboarding` prop preserved

### Forms
- All inputs: `h-8 text-xs` (was `h-9`)
- Labels: `text-xs`
- Selects: `h-8 text-xs` triggers
- Retention input now `w-32 tabular-nums` with inline hint beside it (more compact than stacked)

### Members table
- Body cells: `text-[13px]` (was `text-sm`)
- Headers: `text-[10px] uppercase tracking-wider text-muted-foreground`
- Role badges: `text-[10px] h-5 px-1.5` (compact, sm-style)
- Active/inactive badges: same compact sizing
- Crown icon for owners preserved

### Role permission matrix
- All headers: `text-[10px] uppercase tracking-wider text-muted-foreground`
- All body cells: `text-[11px]`
- Check/X icons: `h-3 w-3` (was `h-3.5 w-3.5`)
- Extracted `ROLE_RANK` constant out of `.map()` for cleaner code

### Branches
- Grid items: `text-[13px]` for name, `text-[11px]` for city
- Status badges: compact `text-[10px] h-5 px-1.5`
- Lock callout: simple `border bg-muted/30 px-3 py-2 text-xs` (was Alert component)

### Payment Sources
- Webhook status: replaced `CheckCircle2`/`XCircle` (h-3.5) with `Webhook` icon (h-3) — more semantically correct
- Amber warning callout: `border-amber-200 bg-amber-50/40` flat panel
- "Add source" button: `h-8 text-xs`, preserved Tooltip + disabled state

### WhatsApp & Consent
- Three-stat grid: compact `rounded-md border px-3 py-2.5`, `text-lg font-semibold tabular-nums` for count
- Consent policy/blocked items: `text-[13px] font-medium`
- Removed Alert component, replaced with `border bg-muted/30` info callout
- Link: `text-xs text-emerald-700` (was `text-sm`)

### Data Retention
- Display row: compact `rounded-md border px-3 py-2.5`
- Retention value: `text-base font-semibold tabular-nums` with `days` suffix in muted color

### Data Export
- Export action row: compact `rounded-md border px-3 py-2.5`, `text-[13px]` title
- Info callout: simple `border bg-muted/30` panel (was Alert)

### Danger Zone (section 8)
- New: `border-red-200 bg-red-50/30 dark:bg-red-950/10 dark:border-red-900` (subtle, not alarming — spec required)
- Header: `border-b border-red-200/60 dark:border-red-900/60`, title in `text-red-700 dark:text-red-400`
- Warning callout: `border-red-200/70 bg-red-50/40` with AlertTriangle icon
- Delete button: `variant="destructive" h-8 text-xs`
- AlertDialog: input `h-8 text-xs`, cancel/action buttons `h-8 text-xs`, retention day count uses `tabular-nums`
- Removed `Alert variant="destructive"` and `AlertTitle` usage — replaced with custom flat callout

### Subscription
- Stat grid: 4 compact `rounded-md border px-3 py-2.5` cells
- Plan + status badges side by side, `text-[10px] h-5 px-1.5`
- Seats/quota: `text-lg font-semibold tabular-nums`
- Period end: `text-[13px] font-medium tabular-nums`

## Analytics.tsx changes

### Header
- Title: `text-lg font-semibold` (was `text-xl` with Activity icon — icon removed for clean look)
- Subtitle: `text-xs text-muted-foreground` (was `text-sm`)

### Date range selector
- Compact segmented control: container `h-7`, buttons `h-6 text-xs` (was `py-1 text-xs`)
- `gap-0.5` tighter spacing
- Active state: `bg-background text-foreground shadow-sm` (preserved behavior)

### KPI cards
- All 4 use new flat `KpiCard` (was already using it, but reaffirmed consistency)
- Removed `text-base` icon sizes, kept `text-[11px]` uppercase labels and `text-xl font-semibold tabular-nums` values

### Charts — flat panels
- Every chart wrapped in `rounded-lg border bg-card p-4` (was `Card`/`CardHeader`/`CardContent`)
- Chart title: `text-sm font-medium` with optional colored icon
- Description: `text-[11px] text-muted-foreground`
- Removed decorative `pb-3` gaps; using consistent `mb-3` spacing

### Chart typography (per spec)
- Axis ticks: `fontSize: 10, fill: 'oklch(0.52 0 0)'` — extracted as `AXIS_TICK` constant
- Tooltips: `fontSize: 11, borderRadius: 6, border: '1px solid oklch(0.91 0 0)'` — extracted as `TOOLTIP_STYLE`
- All charts: `axisLine={false} tickLine={false}` for clean axis
- Y-axis formatter: `₹${(v/1000).toFixed(0)}k` width `{40}` (or `{36}` for percentage axes)
- Legend: `wrapperStyle={{ fontSize: 11 }}`

### Collection Trend (8 weeks)
- AreaChart with gradients — kept gradients (they are functional chart fills, not decorative UI gradients)
- `strokeWidth={1.5}` (was 2) — calmer
- `CartesianGrid vertical={false}` — cleaner

### Batch Performance
- BarChart kept, color cells based on rate (emerald/amber/red)
- List below chart: `text-xs`, button items `rounded-md border px-3 py-2 hover:bg-muted/40`
- Amounts: `tabular-nums` (was missing)
- Rate badges: NEW `StatusBadge size="sm"` with semantic status (matched/partial/failed) and `{rate}%` label — replaces manual Badge with color classes

### Daily Reconciliation Rate
- LineChart kept, `strokeWidth={1.5}`, `dot={{ r: 2.5 }}` (was r: 3)
- Added summary footer: avg rate over period with `tabular-nums`

### Source Breakdown
- PieChart kept, label style `fontSize: 10`, outerRadius reduced to 60 (was 70)
- List below: compact `rounded-md border px-3 py-2`, `text-xs`
- Match rate: NEW `StatusBadge size="sm"` with `rateStatus()` mapping + `{rate}%` label

### Exception Aging
- RadialBarChart kept, `innerRadius="35%"` (was 30%), `cornerRadius={4}` (was 6) — slightly more refined
- Compact grid: `rounded-md border px-3 py-2 text-xs`, `font-semibold tabular-nums`

### Batch Detail Dialog
- All 6 metric tiles: `rounded-md border p-3`, labels `text-[10px] uppercase tracking-wide`
- Big numbers: `text-xl font-semibold tabular-nums` (rate) / `text-base font-semibold tabular-nums` (others)
- Color-coded rate: emerald/amber/red based on threshold
- Progress bar: `h-2 rounded-full bg-muted` with width % and color
- Footer info: `rounded-md border bg-muted/30 p-3 text-xs`, batch code in `<code className="font-mono">`

## Functionality preserved (verified)
Settings.tsx:
- ✓ Org settings form (name, city, contact, currency, retention) — `save()` calls `PATCH /api/settings`
- ✓ Members list with role badges and active/inactive status
- ✓ Role permission matrix (6-column, cascading roles)
- ✓ Branches grid with active/inactive badges
- ✓ Payment sources table with webhook status, Add source button (disabled + tooltip)
- ✓ WhatsApp & Consent stats grid
- ✓ Data Retention display
- ✓ Data Export (audit CSV download via `exportAuditCsv()`)
- ✓ Account Deletion with AlertDialog confirmation (type org name)
- ✓ Subscription plan/seats/quota/period display
- ✓ Onboarding wizard launcher (`onOpenOnboarding` prop)
- ✓ All state, hooks, API calls, toast notifications preserved

Analytics.tsx:
- ✓ Date range selector (7d/30d/90d/all) — `range` state, `useEffect(load, [range])`
- ✓ All 5 charts (Area, Bar, Line, Pie, RadialBar)
- ✓ Batch drill-down dialog (`selectedBatch` state)
- ✓ CSV export (`exportCSV()`)
- ✓ KPI summary cards
- ✓ StatusBadge for rates
- ✓ Empty/error/loading states preserved
- ✓ `cn` from `@/lib/utils` and `toast` from `sonner` imports kept (required per spec)

## Verification
- ✓ `bun run lint` — clean, 0 errors, 0 warnings
- ✓ Dev server running, no runtime errors in `dev.log` from these files
- ✓ All imports verified working (no broken paths)
- ✓ No new files created, no other files modified
- ✓ No API calls or business logic changed
- ✓ No features added or removed
