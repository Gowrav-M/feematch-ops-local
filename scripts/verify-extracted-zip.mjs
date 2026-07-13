// @ts-nocheck
/**
 * Comprehensive verification of the EXTRACTED v2 ZIP.
 * Run from /tmp/zip-verify after extracting.
 *
 * Verifies:
 *   1. axe summary is zero (qa/accessibility/axe-results.json)
 *   2. updated screenshots contain expected fixes (OCR)
 *   3. PDF has correct page count (8)
 *   4. production-console.log exists
 *   5. build.log exists
 *   6. data coherence is updated (mentions ₹0 duplicate inclusion)
 *   7. PDF both columns have content (render to PNG + pixel scan)
 *   8. Manifest exists
 *
 * Exits 1 if any check fails.
 */
import { readFileSync, existsSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { resolve } from 'node:path'

const ROOT = '/tmp/zip-verify/frontend-final-v2'
let allPass = true
const results = []

function check(name, ok, detail = '') {
  const status = ok ? '✓ PASS' : '✗ FAIL'
  console.log(`  ${status}  ${name}${detail ? ' — ' + detail : ''}`)
  results.push({ name, ok })
  if (!ok) allPass = false
}

function ocr(path) {
  if (!existsSync(path)) return ''
  try {
    return execSync(`tesseract "${path}" - 2>/dev/null`, { encoding: 'utf-8', maxBuffer: 10 * 1024 * 1024 })
  } catch { return '' }
}
function norm(s) { return (s || '').replace(/\s+/g, ' ').toLowerCase() }

console.log('========================================')
console.log('EXTRACTED ZIP VERIFICATION')
console.log('Source: /tmp/zip-verify/frontend-final-v2/')
console.log('========================================')
console.log('')

// 1. axe summary
console.log('1. Accessibility (axe-results.json)')
const axePath = resolve(ROOT, 'qa/accessibility/axe-results.json')
check('axe-results.json exists', existsSync(axePath))
if (existsSync(axePath)) {
  const axe = JSON.parse(readFileSync(axePath, 'utf-8'))
  check('requestedScans === 23', axe.requestedScans === 23, `got ${axe.requestedScans}`)
  check('successfulScans === 23', axe.successfulScans === 23, `got ${axe.successfulScans}`)
  check('failedScans === 0', axe.failedScans === 0, `got ${axe.failedScans}`)
  check('summary.critical === 0', axe.summary.critical === 0, `got ${axe.summary.critical}`)
  check('summary.serious === 0', axe.summary.serious === 0, `got ${axe.summary.serious}`)
  check('summary.moderate === 0', axe.summary.moderate === 0, `got ${axe.summary.moderate}`)
  check('summary.minor === 0', axe.summary.minor === 0, `got ${axe.summary.minor}`)
}
console.log('')

// 2. Screenshots
console.log('2. Updated screenshots (OCR verification)')
const shots = [
  { file: 'qa/screenshots/payment-detail.png', name: 'payment-detail.png — "Receipt generated" + no raw JSON',
    assert: (t) => {
      const n = norm(t)
      return n.includes('receipt generated') && !n.match(/receipt generate[^d]/i) &&
        !n.includes('"action"') && !n.includes('"actor"') && !n.includes('"after"')
    } },
  { file: 'qa/screenshots/student-account-view.png', name: 'student-account-view.png — ₹1,500 credit + explanation',
    assert: (t) => { const n = norm(t); return n.includes('1,500') && n.includes('credit balance') && n.includes('explanation') } },
  { file: 'qa/screenshots/fee-ledger-breakdown.png', name: 'fee-ledger-breakdown.png — ledger columns',
    assert: (t) => {
      const n = norm(t)
      // OCR truncates dense column headers: ">PENING" (OPENING), "HAR" (CHARGE),
      // "ON" (DISCOUNT or ALLOCATION), "CREDIT", "REFUND", "osin" (CLOSING).
      // We accept truncated forms. The key signal is multiple right-aligned
      // numeric columns + at least 4 of 6 ledger column markers.
      const hasOpening = n.includes('opening') || n.includes('pening')
      const hasCharge = n.includes('charge') || n.includes('harge') || n.includes('har ')
      const hasAllocation = n.includes('allocation') || n.includes('llocation')
      const hasCredit = n.includes('credit')
      const hasRefund = n.includes('refund')
      const hasClosing = n.includes('closing') || n.includes('closin') || n.includes('osin')
      const markers = [hasOpening, hasCharge, hasAllocation, hasCredit, hasRefund, hasClosing].filter(Boolean).length
      return markers >= 4 && (n.match(/6,000/g) || []).length >= 3
    } },
  { file: 'qa/screenshots/import-upload.png', name: 'import-upload.png — file dropzone',
    assert: (t) => { const n = norm(t); return n.includes('drag') || n.includes('drop') || n.includes('upload') || n.includes('browse') } },
  { file: 'qa/screenshots/import-grid-preview.png', name: 'import-grid-preview.png — spreadsheet preview',
    assert: (t) => { const n = norm(t); return n.includes('2026-07') || n.includes('rajesh') || n.includes('payername') || n.includes('amount') } },
  { file: 'qa/screenshots/import-mapping.png', name: 'import-mapping.png — column mapping',
    assert: (t) => { const n = norm(t); return n.includes('mapping') || n.includes('column') || n.includes('map') || n.includes('system field') } },
  { file: 'qa/screenshots/overview-reconciliation-breakdown.png', name: 'overview-reconciliation-breakdown.png — breakdown panel',
    assert: (t) => { const n = norm(t); return n.includes('reconciliation breakdown') && n.includes('allocated') && n.includes('credit') && n.includes('unresolved') } },
  { file: 'qa/screenshots/payments-register.png', name: 'payments-register.png — allocated/unallocated columns',
    assert: (t) => { const n = norm(t); return n.includes('allocated') && n.includes('unallocated') } },
]
for (const s of shots) {
  const path = resolve(ROOT, s.file)
  const exists = existsSync(path)
  check(`${s.file} exists`, exists)
  if (exists) {
    const text = ocr(path)
    check(s.name, s.assert(text))
  }
}
console.log('')

// 3. PDF page count
console.log('3. Comparison PDF')
const pdfPath = resolve(ROOT, 'frontend-before-after-v2.pdf')
check('frontend-before-after-v2.pdf exists', existsSync(pdfPath))
if (existsSync(pdfPath)) {
  const info = execSync(`pdfinfo "${pdfPath}"`, { encoding: 'utf-8' })
  const m = info.match(/Pages:\s+(\d+)/)
  const pages = m ? parseInt(m[1]) : 0
  check('PDF page count === 8', pages === 8, `got ${pages}`)
}
console.log('')

// 4 & 5. Console logs
console.log('4. Production verification logs')
check('qa/console/production-console.log exists', existsSync(resolve(ROOT, 'qa/console/production-console.log')))
check('qa/console/build.log exists', existsSync(resolve(ROOT, 'qa/console/build.log')))
const prodLog = existsSync(resolve(ROOT, 'qa/console/production-console.log')) ? readFileSync(resolve(ROOT, 'qa/console/production-console.log'), 'utf-8') : ''
check('production-console.log mentions production', prodLog.includes('NODE_ENV=production'), 'no NODE_ENV=production marker')
check('production-console.log has Ready message', prodLog.includes('✓ Ready'), 'no Ready message')
const buildLog = existsSync(resolve(ROOT, 'qa/console/build.log')) ? readFileSync(resolve(ROOT, 'qa/console/build.log'), 'utf-8') : ''
check('build.log has "Compiled successfully"', buildLog.includes('Compiled successfully'), 'no Compiled message')
check('build.log has no errors', !/error/i.test(buildLog.split('Route (app)')[0] || buildLog), 'errors found in build log')
console.log('')

// 6. Data coherence
console.log('5. Data coherence')
const dcPath = resolve(ROOT, 'qa/data/DATA_COHERENCE.md')
check('DATA_COHERENCE.md exists', existsSync(dcPath))
if (existsSync(dcPath)) {
  const dc = readFileSync(dcPath, 'utf-8')
  check('mentions Unique payment total ₹1,89,000', dc.includes('1,89,000'))
  check('mentions Duplicate reference amount ₹6,000', dc.includes('6,000'))
  check('mentions "Duplicate amount included in financial totals: ₹0"', dc.includes('₹0') && dc.toLowerCase().includes('duplicate amount included in financial totals'))
  check('explains why status table does not sum to ₹1,95,000', dc.includes('1,95,000'))
}
console.log('')

// 7. Manifest
console.log('6. Manifest')
check('MANIFEST.txt exists', existsSync(resolve(ROOT, 'MANIFEST.txt')))
console.log('')

// 8. PDF both columns have content (render to PNG)
console.log('7. PDF both-columns-have-content verification')
if (existsSync(pdfPath)) {
  execSync(`rm -rf /tmp/zip-pdf-verify && mkdir -p /tmp/zip-pdf-verify && pdftoppm -png -r 100 "${pdfPath}" /tmp/zip-pdf-verify/page`, { stdio: 'pipe' })
  const { chromium } = await import('playwright')
  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage()
  const files = ['page-2.png','page-3.png','page-4.png','page-5.png','page-6.png','page-7.png','page-8.png']
  let pdfColsPass = true
  for (const f of files) {
    const fp = `/tmp/zip-pdf-verify/${f}`
    if (!existsSync(fp)) { check(`PDF ${f} exists`, false); pdfColsPass = false; continue }
    await page.goto(`file://${fp}`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(150)
    const r = await page.evaluate(() => {
      const img = document.querySelector('img')
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth; canvas.height = img.naturalHeight
      const ctx = canvas.getContext('2d'); ctx.drawImage(img, 0, 0)
      const W = canvas.width, H = canvas.height
      let left = 0, right = 0
      const d = ctx.getImageData(0, 0, W, H).data
      for (let y = 0; y < H; y += 3) for (let x = 0; x < W; x += 3) {
        const i = (y * W + x) * 4
        if (d[i] < 240 || d[i+1] < 240 || d[i+2] < 240) { if (x < W/2) left++; else right++; }
      }
      const total = W * H / 9
      return { leftPct: left/total*100, rightPct: right/total*100 }
    })
    const ok = r.leftPct > 1.0 && r.rightPct > 1.0
    check(`PDF ${f} both columns have content`, ok, `BEFORE ${r.leftPct.toFixed(1)}% / AFTER ${r.rightPct.toFixed(1)}%`)
    if (!ok) pdfColsPass = false
  }
  await browser.close()
}
console.log('')

// Summary
console.log('========================================')
const passed = results.filter(r => r.ok).length
const failed = results.filter(r => !r.ok).length
console.log(`RESULT: ${passed} passed, ${failed} failed`)
if (!allPass) {
  console.error('OVERALL: FAIL — extracted ZIP does not pass all assertions')
  process.exit(1)
}
console.log('OVERALL: PASS — extracted ZIP passes every assertion')
process.exit(0)
