// @ts-nocheck
/**
 * Build the v3 comparison PDF.
 * Uses GENUINE historical screenshots from commit a319869 where available.
 * Reconstructions are prominently labelled.
 *
 * Output: release/frontend-final-v3/frontend-before-after-v3.pdf
 */
import { chromium } from 'playwright'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = '/home/z/my-project/release/frontend-final-v3'
const BEFORE = resolve(ROOT, 'before')
const AFTER = resolve(ROOT, 'after')
const OUT_PDF = resolve(ROOT, 'frontend-before-after-v3.pdf')
const OUT_HTML = resolve(ROOT, 'comparison/frontend-before-after-v3.html')
mkdirSync(resolve(ROOT, 'comparison'), { recursive: true })

function dataUri(path) {
  if (!existsSync(path)) throw new Error(`Missing: ${path}`)
  const b64 = readFileSync(path).toString('base64')
  return `data:image/png;base64,${b64}`
}

const pages = [
  {
    title: 'App Shell / Overview',
    beforePath: resolve(BEFORE, 'genuine/desktop-1440-overview.png'),
    afterPath: resolve(AFTER, 'overview.png'),
    beforeKind: 'genuine',
    notes: ['Earlier design used "VERIFIED COLLECTED" terminology, 4 equal KPI tiles. After: Dark navigation rail, reconciliation breakdown panel showing Allocated/Credit/Matched-unallocated/Unresolved buckets.'],
  },
  {
    title: 'Reconciliation',
    beforePath: resolve(BEFORE, 'genuine/desktop-1440-reconciliation.png'),
    afterPath: resolve(AFTER, 'reconciliation.png'),
    beforeKind: 'genuine',
    notes: ['Earlier design used a simple list. After: Command centre layout with source-of-truth classification, evidence/suggestion visual distinction.'],
  },
  {
    title: 'Payments Register',
    beforePath: resolve(BEFORE, 'genuine/desktop-1440-payments.png'),
    afterPath: resolve(AFTER, 'payments-register.png'),
    beforeKind: 'genuine',
    notes: ['Earlier design had Amount/Source/UTR/Status columns. After: Verification-source sub-label, Allocated+Unallocated columns, summary footer excluding duplicates.'],
  },
  {
    title: 'Payment Detail',
    beforePath: resolve(BEFORE, 'before-payment-detail-reconstructed.png'),
    afterPath: resolve(AFTER, 'payment-detail.png'),
    beforeKind: 'reconstructed',
    notes: ['Before: Raw JSON audit entries ("Receipt Generate", "action":"...", "actor":"..."). After: Business-readable timeline ("Receipt generated", "Payment matched to Navya Sinha"). No raw JSON.'],
  },
  {
    title: 'Student Account',
    beforePath: resolve(BEFORE, 'before-student-account-reconstructed.png'),
    afterPath: resolve(AFTER, 'student-account-view.png'),
    beforeKind: 'reconstructed',
    notes: ['Before: Overpayment hidden behind "Paid" status. After: ₹1,500 Credit Balance tile + per-instance overpayment explanation panel.'],
  },
  {
    title: 'Fee Ledger',
    beforePath: resolve(BEFORE, 'genuine/desktop-1440-fee-ledger.png'),
    afterPath: resolve(AFTER, 'fee-ledger-breakdown.png'),
    beforeKind: 'genuine',
    notes: ['Before: Amount/Paid/Discount/Status only. After: 8 ledger columns — Opening, Charge, Discount, Waiver, Allocation, Credit, Refund, Closing — with summary totals.'],
  },
  {
    title: 'Imports',
    beforePath: resolve(BEFORE, 'genuine/desktop-1440-imports.png'),
    afterPath: resolve(AFTER, 'import-upload.png'),
    beforeKind: 'genuine',
    notes: ['Before: CSV paste textarea only. After: File upload dropzone (primary) + spreadsheet grid preview + column mapping UI + row-level validation.'],
  },
  {
    title: 'Mobile Reconciliation',
    beforePath: resolve(BEFORE, 'genuine/desktop-1440-reconciliation.png'),
    afterPath: resolve(AFTER, 'mobile-reconciliation-queue.png'),
    beforeKind: 'genuine',
    notes: ['Before: Desktop-only layout. After: Mobile sequential reconciliation workflow at 390px width.'],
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
        <div><h1>${idx}. ${p.title}</h1><p class="page-subtitle">Earlier design (before) → Current design (after)</p></div>
        <div class="page-number">Page ${idx} of ${pages.length}</div>
      </header>
      <div class="comparison">
        <div class="col">
          <div class="col-label before-label">BEFORE ${beforeBadge}</div>
          <img src="${beforeUri}" alt="Before" />
        </div>
        <div class="col">
          <div class="col-label after-label">AFTER <span class="badge-genuine">LIVE — current build</span></div>
          <img src="${afterUri}" alt="After" />
        </div>
      </div>
      <div class="notes"><h3>What changed</h3><ul>${p.notes.map(n => `<li>${n}</li>`).join('')}</ul></div>
    </section>`
}

const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>FeeMatch Ops — Before/After v3</title>
<style>
* { box-sizing: border-box; margin: 0; padding: 0; }
@page { size: A4 landscape; margin: 0; }
html, body { background: white; color: #0f172a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
.page { width: 297mm; height: 210mm; padding: 12mm 14mm; page-break-after: always; display: flex; flex-direction: column; }
.page:last-child { page-break-after: auto; }
.page-header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #0f172a; padding-bottom: 6mm; margin-bottom: 5mm; }
.page-header h1 { font-size: 18pt; font-weight: 700; }
.page-subtitle { font-size: 10pt; color: #475569; margin-top: 1mm; }
.page-number { font-size: 9pt; color: #64748b; font-family: monospace; }
.comparison { display: grid; grid-template-columns: 1fr 1fr; gap: 6mm; flex: 1; min-height: 0; }
.col { display: flex; flex-direction: column; min-height: 0; }
.col-label { font-size: 8pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; padding: 2mm 3mm; color: white; display: flex; justify-content: space-between; align-items: center; }
.before-label { background: #b91c1c; }
.after-label { background: #15803d; }
.badge-genuine { background: rgba(255,255,255,0.2); padding: 0.5mm 2mm; border-radius: 2px; font-size: 7pt; }
.badge-reconstructed { background: #f59e0b; color: #78350f; padding: 0.5mm 2mm; border-radius: 2px; font-size: 7pt; font-weight: 700; }
.col img { width: 100%; height: 95mm; object-fit: contain; object-position: top left; border: 1px solid #cbd5e1; border-top: none; background: #f8fafc; padding: 2mm; }
.notes { margin-top: 5mm; padding: 4mm 5mm; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 3px; }
.notes h3 { font-size: 9pt; font-weight: 700; margin-bottom: 2mm; }
.notes ul { list-style: disc; padding-left: 5mm; }
.notes li { font-size: 8.5pt; color: #334155; margin-bottom: 1.5mm; line-height: 1.45; }
.cover { width: 297mm; height: 210mm; padding: 30mm 40mm; page-break-after: always; background: #0f172a; color: white; display: flex; flex-direction: column; justify-content: center; }
.cover h1 { font-size: 36pt; font-weight: 700; margin-bottom: 6mm; }
.cover .cover-sub { font-size: 14pt; color: #94a3b8; margin-bottom: 20mm; }
.cover .cover-meta { font-size: 10pt; color: #64748b; font-family: monospace; line-height: 1.8; }
.cover .cover-note { margin-top: 20mm; padding: 6mm 8mm; background: rgba(255,255,255,0.05); border-left: 3px solid #f59e0b; font-size: 9pt; color: #cbd5e1; line-height: 1.5; }
.cover .cover-note strong { color: #f59e0b; }
</style></head><body>
<section class="cover">
<h1>FeeMatch Ops</h1>
<div class="cover-sub">Before / After Comparison v3 — Final Release</div>
<div class="cover-meta">
Date: 2026-07-13<br/>
Comparison pages: ${pages.length}<br/>
Method: Playwright-rendered HTML → PDF<br/>
Before source: git commit a319869 (${pages.filter(p=>p.beforeKind==='genuine').length} genuine + ${pages.filter(p=>p.beforeKind==='reconstructed').length} reconstructed)<br/>
After source: live dev server (localhost:3000), captured 2026-07-13
</div>
<div class="cover-note">
<strong>SOURCE TRANSPARENCY:</strong> ${pages.filter(p=>p.beforeKind==='genuine').length} of ${pages.length} BEFORE images are GENUINE historical screenshots from git commit a319869. ${pages.filter(p=>p.beforeKind==='reconstructed').length} are RECONSTRUCTED static HTML renderings (Payment Detail timeline, Student Account credit panel, Import Mapping step) — each prominently labelled "⚠ RECONSTRUCTED — not an original screenshot". All AFTER images are live screenshots of the current build.
</div>
</section>
${pages.map((p, i) => renderPage(p, i + 1)).join('')}
</body></html>`

writeFileSync(OUT_HTML, html)
console.log(`Wrote HTML: ${OUT_HTML}`)

async function main() {
  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage()
  await page.goto(`file://${OUT_HTML}`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  await page.pdf({ path: OUT_PDF, width: '297mm', height: '210mm', printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } })
  console.log(`Wrote PDF: ${OUT_PDF}`)
  await browser.close()
}
main().catch(e => { console.error(e); process.exit(1) })
