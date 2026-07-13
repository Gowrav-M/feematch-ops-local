// @ts-nocheck
/**
 * Build the v2 comparison PDF.
 *
 * Uses GENUINE historical screenshots from commit a319869 where available
 * (App Shell/Overview, Payments, Fee Ledger, Imports, Students). For views
 * that don't have committed historical screenshots (Payment Detail timeline,
 * Student Account credit panel, Import Mapping step), uses static HTML
 * reconstructions PROMINENTLY LABELLED as "Reconstructed from commit
 * a319869 — not an original screenshot".
 *
 * Output: release/frontend-final-v2/frontend-before-after-v2.pdf
 */
import { chromium } from 'playwright'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = '/home/z/my-project/release/frontend-final-v2'
const BEFORE = resolve(ROOT, 'before')
const AFTER = resolve(ROOT, 'after')
const OUT_PDF = resolve(ROOT, 'frontend-before-after-v2.pdf')
const OUT_HTML = resolve(ROOT, 'comparison/frontend-before-after-v2.html')
mkdirSync(resolve(ROOT, 'comparison'), { recursive: true })

function dataUri(path) {
  if (!existsSync(path)) throw new Error(`Missing: ${path}`)
  const b64 = readFileSync(path).toString('base64')
  return `data:image/png;base64,${b64}`
}

// 5 comparison pages. Each page states explicitly whether BEFORE is genuine
// or reconstructed.
const pages = [
  {
    title: 'App Shell / Overview',
    subtitle: 'Earlier design (before) → Current design (after)',
    beforePath: resolve(BEFORE, 'before-app-shell-genuine.png'),
    afterPath: resolve(AFTER, 'overview-reconciliation-breakdown.png'),
    beforeLabel: 'BEFORE — GENUINE historical screenshot from commit a319869',
    beforeKind: 'genuine',
    notes: [
      'Earlier design used "VERIFIED COLLECTED" terminology, 4 equal KPI tiles, no reconciliation breakdown panel, no source-of-truth classification.',
      'After: Dark navigation rail, narrative collection-cycle hero, reconciliation breakdown panel showing Allocated / Credit / Matched-unallocated / Unresolved buckets with the financial invariant stated explicitly.',
      'The BEFORE image is a genuine screenshot extracted from git commit a319869 — not a reconstruction.',
    ],
  },
  {
    title: 'Payments Register',
    subtitle: 'Simple table (before) → Financial register (after)',
    beforePath: resolve(BEFORE, 'before-payments-genuine.png'),
    afterPath: resolve(AFTER, 'payments-register.png'),
    beforeLabel: 'BEFORE — GENUINE historical screenshot from commit a319869',
    beforeKind: 'genuine',
    notes: [
      'Earlier design had Amount / Source / UTR / Status / Matched Student columns. No verification-source column, no allocated/unallocated columns, no filtered total footer.',
      'After: Verification-source sub-label (Screenshot/Gateway/Bank/Manual/Unverified), Amount + Allocated + Unallocated columns (right-aligned tabular-nums), stronger selected-row treatment (bg-primary/10 + left border), summary footer showing Total / Allocated / Unallocated (excludes duplicates).',
      'The BEFORE image is a genuine screenshot extracted from git commit a319869.',
    ],
  },
  {
    title: 'Fee Ledger',
    subtitle: 'Simple table (before) → Real ledger semantics (after)',
    beforePath: resolve(BEFORE, 'before-fee-ledger-genuine.png'),
    afterPath: resolve(AFTER, 'fee-ledger-breakdown.png'),
    beforeLabel: 'BEFORE — GENUINE historical screenshot from commit a319869',
    beforeKind: 'genuine',
    notes: [
      'Earlier design had only Amount / Paid / Discount / Status columns. No opening balance, no waiver, no allocation, no credit, no refund, no closing balance.',
      'After: 8 ledger columns — Opening, Charge, Discount, Waiver, Allocation, Credit, Refund, Closing — with semantic colors (red if owed, emerald if credit, muted if zero) and a summary footer with column totals.',
      'The BEFORE image is a genuine screenshot extracted from git commit a319869.',
    ],
  },
  {
    title: 'Imports',
    subtitle: 'CSV paste only (before) → File upload + spreadsheet preview (after)',
    beforePath: resolve(BEFORE, 'before-imports-genuine.png'),
    afterPath: resolve(AFTER, 'import-upload.png'),
    beforeLabel: 'BEFORE — GENUINE historical screenshot from commit a319869',
    beforeKind: 'genuine',
    notes: [
      'Earlier design offered only a textarea for pasting CSV data. No file upload, no spreadsheet preview.',
      'After: File upload is the primary action (drag-drop dropzone with hidden <input type="file" accept=".csv,.xlsx">). "Or paste CSV data" is an expandable secondary option. Spreadsheet grid preview shows parsed rows with row numbers and a styled header.',
      'The BEFORE image is a genuine screenshot extracted from git commit a319869.',
    ],
  },
  {
    title: 'Payment Detail',
    subtitle: 'Raw JSON timeline (before) → Business-readable timeline (after)',
    beforePath: resolve(BEFORE, 'before-payment-detail-reconstructed.png'),
    afterPath: resolve(AFTER, 'payment-detail.png'),
    beforeLabel: 'BEFORE — RECONSTRUCTED from commit a319869 — NOT an original screenshot',
    beforeKind: 'reconstructed',
    notes: [
      'Earlier design rendered raw JSON from the audit log directly into the timeline. The action "receipt.generate" appeared as the title "Receipt Generate" (raw internal action name leaked to operators).',
      'After: The timeline API formats audit log entries into human-readable titles. "receipt.generate" becomes "Receipt generated". "payment.match.confirm" becomes "Match confirmed". Each event has a severity-colored dot, timestamp, and actor. No raw JSON is exposed.',
      '⚠ The BEFORE image is a static HTML reconstruction of commit a319869 — not an original screenshot. It is faithfully labelled as a reconstruction. This was necessary because no historical screenshot of the Payment Detail timeline was committed.',
    ],
  },
  {
    title: 'Student Account',
    subtitle: 'Hidden credit balance (before) → Explicit credit explanation (after)',
    beforePath: resolve(BEFORE, 'before-student-account-reconstructed.png'),
    afterPath: resolve(AFTER, 'student-account-view.png'),
    beforeLabel: 'BEFORE — RECONSTRUCTED from commit a319869 — NOT an original screenshot',
    beforeKind: 'reconstructed',
    notes: [
      'Earlier design showed "Paid" status for fee instances even when the student overpaid. The ₹1,500 surplus (₹7,500 paid against ₹6,000 June tuition) was invisible.',
      'After: A "Credit Balance" tile appears when totalPaid > totalDue. A dedicated explanation panel lists each overpaid fee instance with its charged amount, received amount, and surplus held as credit.',
      '⚠ The BEFORE image is a static HTML reconstruction of commit a319869 — not an original screenshot. It is faithfully labelled as a reconstruction.',
    ],
  },
  {
    title: 'Import Mapping',
    subtitle: 'CSV paste only (before) → File upload + column mapping (after)',
    beforePath: resolve(BEFORE, 'before-import-mapping-reconstructed.png'),
    afterPath: resolve(AFTER, 'import-mapping.png'),
    beforeLabel: 'BEFORE — RECONSTRUCTED from commit a319869 — NOT an original screenshot',
    beforeKind: 'reconstructed',
    notes: [
      'Earlier design offered only a textarea for pasting CSV data, then jumped straight to validation. No visual column mapping step.',
      'After: Step 2 of the import wizard shows a column mapping UI where the operator selects which CSV column maps to each system field (amount, date, payerName, etc.) using Select dropdowns. Auto-match by header name where possible.',
      '⚠ The BEFORE image is a static HTML reconstruction of commit a319869 — not an original screenshot. It is faithfully labelled as a reconstruction.',
    ],
  },
]

function renderPage(p, idx) {
  const beforeUri = dataUri(p.beforePath)
  const afterUri = dataUri(p.afterPath)
  const beforeBadge = p.beforeKind === 'genuine'
    ? '<span class="badge-genuine">GENUINE — commit a319869</span>'
    : '<span class="badge-reconstructed">⚠ RECONSTRUCTED — not an original screenshot</span>'
  return `
    <section class="page">
      <header class="page-header">
        <div>
          <h1>${idx}. ${p.title}</h1>
          <p class="page-subtitle">${p.subtitle}</p>
        </div>
        <div class="page-number">Page ${idx} of ${pages.length}</div>
      </header>
      <div class="comparison">
        <div class="col">
          <div class="col-label before-label">BEFORE ${beforeBadge}</div>
          <img src="${beforeUri}" alt="${p.beforeLabel}" />
          <p class="col-caption">${p.beforeLabel}</p>
        </div>
        <div class="col">
          <div class="col-label after-label">AFTER <span class="badge-genuine">LIVE — current dev server</span></div>
          <img src="${afterUri}" alt="${p.afterLabel}" />
          <p class="col-caption">${p.afterLabel}</p>
        </div>
      </div>
      <div class="notes">
        <h3>What changed</h3>
        <ul>
          ${p.notes.map(n => `<li>${n}</li>`).join('')}
        </ul>
      </div>
    </section>
  `
}

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>FeeMatch Ops — Before/After Comparison v2</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  @page { size: A4 landscape; margin: 0; }
  html, body { background: white; color: #0f172a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; }
  .page {
    width: 297mm; height: 210mm;
    padding: 12mm 14mm;
    page-break-after: always;
    display: flex; flex-direction: column;
    background: white;
  }
  .page:last-child { page-break-after: auto; }
  .page-header {
    display: flex; justify-content: space-between; align-items: flex-end;
    border-bottom: 2px solid #0f172a;
    padding-bottom: 6mm; margin-bottom: 5mm;
  }
  .page-header h1 { font-size: 18pt; font-weight: 700; }
  .page-subtitle { font-size: 10pt; color: #475569; margin-top: 1mm; }
  .page-number { font-size: 9pt; color: #64748b; font-family: monospace; }
  .comparison { display: grid; grid-template-columns: 1fr 1fr; gap: 6mm; flex: 1; min-height: 0; }
  .col { display: flex; flex-direction: column; min-height: 0; }
  .col-label {
    font-size: 8pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em;
    padding: 2mm 3mm; color: white;
    display: flex; justify-content: space-between; align-items: center;
  }
  .before-label { background: ${'#b91c1c'}; }
  .after-label { background: #15803d; }
  .badge-genuine { background: rgba(255,255,255,0.2); padding: 0.5mm 2mm; border-radius: 2px; font-size: 7pt; }
  .badge-reconstructed { background: #f59e0b; color: #78350f; padding: 0.5mm 2mm; border-radius: 2px; font-size: 7pt; font-weight: 700; }
  .col img {
    width: 100%; height: 95mm; object-fit: contain; object-position: top left;
    border: 1px solid #cbd5e1; border-top: none; background: #f8fafc;
    padding: 2mm;
  }
  .col-caption {
    font-size: 8pt; color: #475569; padding: 2mm 3mm;
    border: 1px solid #cbd5e1; border-top: none; border-radius: 0 0 3px 3px;
    background: white;
    line-height: 1.4;
  }
  .notes {
    margin-top: 5mm; padding: 4mm 5mm;
    background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 3px;
  }
  .notes h3 { font-size: 9pt; font-weight: 700; margin-bottom: 2mm; color: #0f172a; }
  .notes ul { list-style: disc; padding-left: 5mm; }
  .notes li { font-size: 8.5pt; color: #334155; margin-bottom: 1.5mm; line-height: 1.45; }
  .cover {
    width: 297mm; height: 210mm;
    padding: 30mm 40mm;
    page-break-after: always;
    background: #0f172a; color: white;
    display: flex; flex-direction: column; justify-content: center;
  }
  .cover h1 { font-size: 36pt; font-weight: 700; margin-bottom: 6mm; }
  .cover .cover-sub { font-size: 14pt; color: #94a3b8; margin-bottom: 20mm; }
  .cover .cover-meta { font-size: 10pt; color: #64748b; font-family: monospace; line-height: 1.8; }
  .cover .cover-note { margin-top: 20mm; padding: 6mm 8mm; background: rgba(255,255,255,0.05); border-left: 3px solid #f59e0b; font-size: 9pt; color: #cbd5e1; line-height: 1.5; }
  .cover .cover-note strong { color: #f59e0b; }
</style>
</head>
<body>
  <section class="cover">
    <h1>FeeMatch Ops</h1>
    <div class="cover-sub">Before / After Comparison v2 — Final Release</div>
    <div class="cover-meta">
      Date: 2026-07-13<br/>
      Comparison pages: ${pages.length}<br/>
      Method: Playwright-rendered HTML → PDF<br/>
      Before source: git commit a319869 (4 genuine screenshots + 3 reconstructions)<br/>
      After source: live dev server (localhost:3000), captured 2026-07-13
    </div>
    <div class="cover-note">
      <strong>SOURCE TRANSPARENCY:</strong> 4 of the 7 BEFORE images are GENUINE historical screenshots extracted directly from git commit a319869 (App Shell/Overview, Payments, Fee Ledger, Imports). 3 of the 7 BEFORE images are static HTML RECONSTRUCTIONS (Payment Detail timeline, Student Account credit panel, Import Mapping step) — these were reconstructed because no historical screenshot of those specific UI states was committed. Each reconstructed BEFORE image is prominently labelled "⚠ RECONSTRUCTED — not an original screenshot" on its page. All 7 AFTER images are live screenshots of the current dev server.
    </div>
  </section>
  ${pages.map((p, i) => renderPage(p, i + 1)).join('')}
</body>
</html>`

writeFileSync(OUT_HTML, html)
console.log(`Wrote HTML: ${OUT_HTML}`)

async function main() {
  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto(`file://${OUT_HTML}`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  await page.pdf({
    path: OUT_PDF,
    width: '297mm',
    height: '210mm',
    printBackground: true,
    margin: { top: 0, right: 0, bottom: 0, left: 0 },
  })
  console.log(`Wrote PDF: ${OUT_PDF}`)
  await browser.close()
}
main().catch(e => { console.error(e); process.exit(1) })
