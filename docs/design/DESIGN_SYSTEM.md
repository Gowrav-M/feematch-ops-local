# FeeMatch Ops — Design System

## Brand Concept

FeeMatch Ops is a financial reconciliation command centre for Indian coaching institutes. The product communicates accuracy, financial trust, control, and calmness. It feels like a serious financial operations product — not a generic AI dashboard.

The visual identity uses a dark navigation rail against a warm light content area, creating a "serious tool" impression. The split between dark and light surfaces is the primary brand differentiator.

## Logo

### Symbol
Two interlocking brackets converging into a single match point with a halo ring. Represents two records (payment + student) becoming one confirmed result.

### Variants
- **Full wordmark:** LogoMark + "FeeMatch" (semibold) + "Ops" (regular, muted)
- **Compact mark:** LogoMark only (24×24px container)
- **Dark background:** White/10 background container with white mark
- **Light background:** Primary background container with primary-foreground mark
- **Monochrome:** Uses `currentColor` for all elements
- **Favicon:** Dark rounded square with white mark (32×32 SVG)

### Clear Space
Minimum 8px clear space on all sides. Logo height minimum: 28px (compact mark 16px usable).

### Incorrect Usage
- Do not recolour the mark
- Do not add gradients
- Do not stretch or compress
- Do not add shadows or glow effects
- Do not use Lucide icons as the logo

## Typography

### Font Family
- **Sans:** Geist Sans (with features: tnum, cv01, cv03, cv04, ss01)
- **Mono:** Geist Mono (with feature: tnum)

### Type Scale

| Token | Size | Weight | Usage |
|-------|------|--------|-------|
| Page title | 18px (text-lg) | 600 (semibold) | View h1 |
| Section title | 14px (text-sm) | 500 (medium) | Panel headers |
| Body | 13px (text-[13px]) | 400 (regular) | Table body, paragraphs |
| Secondary body | 12px (text-xs) | 400 (regular) | Subtitles, descriptions |
| Caption | 11px (text-[11px]) | 400 (regular) | Timestamps, metadata |
| Label | 10px (text-[10px]) | 600 (semibold) | Uppercase section labels |
| Numeric metric | 20-24px | 600 (semibold) | KPI values, amounts |
| Code/reference | 11px (text-[11px]) | 400 (mono) | UTRs, IDs, references |

### Rules
- Tabular numerals (`tabular-nums`) on ALL numeric values
- `font-mono` for UTRs, references, IDs, phone numbers
- No all-uppercase except 10px labels with `tracking-wider`
- Currency values right-aligned in tables
- ₹ symbol always present for INR amounts

## Colour System

### Surface Colours

| Token | Light Value | Dark Value | Usage |
|-------|-------------|------------|-------|
| Background | oklch(0.98 0.002 80) | oklch(0.14 0 0) | Page background |
| Card | oklch(1 0 0) | oklch(0.18 0 0) | Panels, tables |
| Rail (sidebar) | oklch(0.18 0 0) | oklch(0.12 0 0) | Navigation rail |
| Border | oklch(0.90 0.002 80) | oklch(1 0 0 / 8%) | All borders |
| Muted | oklch(0.95 0.002 80) | oklch(0.24 0 0) | Muted backgrounds |

### Text Colours

| Token | Light Value | Usage |
|-------|-------------|-------|
| Foreground | oklch(0.16 0 0) | Primary text |
| Muted foreground | oklch(0.50 0 0) | Secondary text |
| Rail foreground | oklch(0.85 0 0) | Sidebar text |

### Brand Colour

| Token | Value | Usage |
|-------|-------|-------|
| Brand | oklch(0.38 0.05 175) | Deep teal — focus rings, active states |

### Verification States

| State | Colour | Surface Class | Icon |
|-------|--------|---------------|------|
| Gateway verified | Emerald | `.verified-surface` | ShieldCheck |
| Bank verified | Emerald | `.verified-surface` | ShieldCheck |
| Manual verified | Blue | — | ShieldCheck |
| Screenshot only | Slate | `.evidence-surface` | ImageIcon |
| Unverified | Amber | — | Clock |

### Match States

| State | Colour | Surface Class | Icon |
|-------|--------|---------------|------|
| AI suggestion (high) | Emerald | `.verified-surface` | CheckCircle2 |
| AI suggestion (medium) | Amber | `.suggestion-surface` | Clock |
| AI suggestion (low) | Red | — | AlertTriangle |
| Human confirmed | Emerald | — | CheckCircle2 |
| Conflict | Red | `.conflict-surface` | XCircle |
| Duplicate | Purple | — | Copy |

### Financial States

| State | Badge Classes |
|-------|---------------|
| Paid/Matched | bg-emerald-50 text-emerald-700 border-emerald-200 |
| Partial | bg-amber-50 text-amber-700 border-amber-200 |
| Overdue | bg-red-50 text-red-700 border-red-200 |
| Unmatched | bg-amber-50 text-amber-700 border-amber-200 |
| Duplicate | bg-purple-50 text-purple-700 border-purple-200 |
| Refund | bg-pink-50 text-pink-700 border-pink-200 |

## Spacing

- Base unit: 4px
- Common gaps: 2px (tight), 4px (default), 8px (section), 12px (panel), 16px (page), 24px (major section)
- Page padding: 24px (px-6 py-5)
- Panel padding: 16px (p-4)
- Table cell padding: 8px vertical, 12px horizontal

## Radius

| Token | Value | Usage |
|-------|-------|-------|
| sm | 4px | Badges, small elements |
| md | 6px | Inputs, buttons |
| lg | 8px | Panels, cards, dialogs |
| xl | 12px | Large containers |

## Shadows

- None by default — financial products should be flat
- Dialog/Sheet: `shadow-lg` (Radix default)
- No decorative shadows on cards or panels

## Motion

### Allowed
- Page transition: `animate-in fade-in duration-150`
- Sheet/Dialog entrance: Radix default (200ms)
- Row hover: `transition-colors` only
- Progress bar: `transition-all duration-500`

### Forbidden
- `hover:-translate-y` (hover lift)
- Bouncing elements
- Continuous animation
- Animated gradients
- Parallax
- Large page transitions

### Reduced Motion
```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
```

## Table Rules

- Header: `text-[10px] uppercase tracking-wider text-muted-foreground`
- Body: `text-[13px]`
- Numeric columns: `tabular-nums` + `text-right`
- Reference columns: `font-mono` + `text-[11px]`
- Row hover: `hover:bg-muted/30`
- Zebra striping: `even:bg-muted/20` (optional)
- Sticky header where scrolling
- Selected row: `bg-secondary`

## Form Rules

- Input height: 32px (h-8)
- Label: `text-xs`
- Error: red text below field
- Focus ring: 2px solid var(--ring)
- Required: asterisk or visual indicator

## Mobile Rules

- Sidebar: Hidden, accessible via hamburger → Sheet drawer
- Tables: Horizontal scroll with sticky first column
- Reconciliation: Sequential workflow (Queue → Evidence → Match)
- Tap targets: Minimum 36px height
- Bottom action bar for primary actions

## Accessibility Rules

- Focus visible: `outline: 2px solid var(--ring); outline-offset: 2px`
- Status badges: icon + label + colour (never colour alone)
- Dialogs: DialogTitle (sr-only if needed) + aria-describedby
- Sheets: SheetTitle + SheetDescription
- Tabular numerals for all numeric content
- Semantic HTML: tables, headings, dialogs
- Keyboard shortcuts disabled when typing in inputs
