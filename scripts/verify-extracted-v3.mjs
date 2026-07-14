// @ts-nocheck
/**
 * Comprehensive verification of the EXTRACTED v3 ZIP.
 */
import { readFileSync, existsSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { resolve } from 'node:path'

const ROOT = '/tmp/zip-v3-verify/frontend-final-v3'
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
  try { return execSync(`tesseract "${path}" - 2>/dev/null`, { encoding: 'utf-8', maxBuffer: 10 * 1024 * 1024 }) } catch { return '' }
}
function norm(s) { return (s || '').replace(/\s+/g, ' ').toLowerCase() }

console.log('========================================')
console.log('EXTRACTED V3 ZIP VERIFICATION')
console.log('========================================\n')

// 1. Axe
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
console.log('2. Screenshots (OCR verification)')
const shots = [
  { file: 'qa/screenshots/payment-detail.png', name: 'payment-detail.png — "Receipt generated" + no raw JSON',
    assert: (t) => { const n = norm(t); return n.includes('receipt generated') && !n.match(/receipt generate[^d]/i) && !n.includes('"action"') && !n.includes('"actor"') && !n.includes('"after"') } },
  { file: 'qa/screenshots/student-account-view.png', name: 'student-account-view.png — ₹1,500 credit + explanation',
    assert: (t) => { const n = norm(t); return n.includes('1,500') && n.includes('credit balance') && (n.includes('explanation') || n.includes('surplus held as credit') || n.includes('outstanding fe')) } },
  { file: 'qa/screenshots/fee-ledger-breakdown.png', name: 'fee-ledger-breakdown.png — ledger columns',
    assert: (t) => {
      const n = norm(t)
      const markers = [n.includes('opening')||n.includes('pening'), n.includes('charge')||n.includes('harge')||n.includes('har '), n.includes('allocation')||n.includes('llocation'), n.includes('credit'), n.includes('refund'), n.includes('closing')||n.includes('closin')||n.includes('osin')].filter(Boolean).length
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
  check(`${s.file} exists`, existsSync(path))
  if (existsSync(path)) { const text = ocr(path); check(s.name, s.assert(text)) }
}
console.log('')

// 3. PDF
console.log('3. Comparison PDF')
const pdfPath = resolve(ROOT, 'frontend-before-after-v3.pdf')
check('PDF exists', existsSync(pdfPath))
if (existsSync(pdfPath)) {
  const info = execSync(`pdfinfo "${pdfPath}"`, { encoding: 'utf-8' })
  const m = info.match(/Pages:\s+(\d+)/)
  check('PDF page count >= 9', m && parseInt(m[1]) >= 9, `got ${m ? m[1] : 'unknown'}`)
}
console.log('')

// 4. Console logs
console.log('4. Production verification')
check('production-console.log exists', existsSync(resolve(ROOT, 'qa/console/production-console.log')))
check('build.log exists', existsSync(resolve(ROOT, 'qa/console/build.log')))
check('PRODUCTION_TEST.md exists', existsSync(resolve(ROOT, 'qa/console/PRODUCTION_TEST.md')))
const prodLog = existsSync(resolve(ROOT, 'qa/console/production-console.log')) ? readFileSync(resolve(ROOT, 'qa/console/production-console.log'), 'utf-8') : ''
check('production-console.log mentions NODE_ENV=production', prodLog.includes('NODE_ENV=production'))
check('production-console.log has Ready message', prodLog.includes('Ready'))
const buildLog = existsSync(resolve(ROOT, 'qa/console/build.log')) ? readFileSync(resolve(ROOT, 'qa/console/build.log'), 'utf-8') : ''
check('build.log has "Compiled successfully"', buildLog.includes('Compiled successfully'))
console.log('')

// 5. Data coherence
console.log('5. Data coherence')
const dcPath = resolve(ROOT, 'qa/data/DATA_COHERENCE.md')
check('DATA_COHERENCE.md exists', existsSync(dcPath))
if (existsSync(dcPath)) {
  const dc = readFileSync(dcPath, 'utf-8')
  check('mentions ₹1,89,000', dc.includes('1,89,000'))
  check('mentions ₹1,44,000', dc.includes('1,44,000'))
  check('mentions ₹6,000', dc.includes('6,000'))
  check('mentions ₹39,000', dc.includes('39,000'))
  check('mentions ₹0', dc.includes('₹0'))
  check('mentions duplicate excluded', dc.toLowerCase().includes('duplicate amount included in financial totals') && dc.includes('₹0'))
}
console.log('')

// 6. Manifest
console.log('6. Manifest')
check('MANIFEST.txt exists', existsSync(resolve(ROOT, 'MANIFEST.txt')))
console.log('')

// 7. Docs
console.log('7. Documentation')
check('DESIGN_SYSTEM.md exists', existsSync(resolve(ROOT, 'docs/DESIGN_SYSTEM.md')))
check('ASSET_MANIFEST.md exists', existsSync(resolve(ROOT, 'docs/ASSET_MANIFEST.md')))
check('screenshot-metadata.json exists', existsSync(resolve(ROOT, 'qa/screenshots/screenshot-metadata.json')))
console.log('')

// Summary
console.log('========================================')
const passed = results.filter(r => r.ok).length
const failed = results.filter(r => !r.ok).length
console.log(`RESULT: ${passed} passed, ${failed} failed`)
if (!allPass) { console.error('OVERALL: FAIL'); process.exit(1) }
console.log('OVERALL: PASS — extracted ZIP passes every assertion')
process.exit(0)
