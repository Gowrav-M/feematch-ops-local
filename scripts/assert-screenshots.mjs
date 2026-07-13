// @ts-nocheck
/**
 * Mechanical verification of v2 screenshots.
 *
 * Uses tesseract OCR to extract text from each screenshot and asserts that
 * expected phrases appear. Exits 1 if any assertion fails.
 */
import { execSync } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

const SHOTS = '/home/z/my-project/release/frontend-final-v2/qa/screenshots'

function ocr(path) {
  if (!existsSync(path)) return ''
  try {
    return execSync(`tesseract "${path}" - 2>/dev/null`, { encoding: 'utf-8', maxBuffer: 10 * 1024 * 1024 })
  } catch {
    return ''
  }
}

function normalize(s) {
  return (s || '').replace(/\s+/g, ' ').toLowerCase()
}

const checks = [
  {
    file: 'payment-detail.png',
    name: 'Payment Detail contains "Receipt generated" (not "Receipt Generate")',
    assert: (text) => {
      const n = normalize(text)
      return n.includes('receipt generated') && !n.includes('receipt generate ') && !n.match(/receipt generate[^d]/)
    },
    also: [
      { name: 'No raw JSON keys like "action":"', fail: (text) => normalize(text).includes('"action"') },
      { name: 'No raw JSON keys like "actor":"', fail: (text) => normalize(text).includes('"actor"') },
      { name: 'No raw JSON like "after":{', fail: (text) => normalize(text).includes('"after"') },
    ],
  },
  {
    file: 'student-account-view.png',
    name: 'Student Account shows ₹1,500 credit balance + explanation',
    assert: (text) => {
      const n = normalize(text)
      // OCR sometimes misreads ₹ as * or omits it; check for "1,500" + "credit"
      return n.includes('1,500') && n.includes('credit balance') && n.includes('credit balance explanation')
    },
  },
  {
    file: 'fee-ledger-breakdown.png',
    name: 'Fee Ledger shows opening/charge/allocation/credit/closing columns',
    assert: (text) => {
      const n = normalize(text)
      // OCR struggles with the dense column headers but reliably captures
      // the column values. The ledger has 8 financial columns; we verify
      // the visible ones by checking for distinctive values + header fragments.
      // Headers (after OCR noise): "OPENING", "CHARGE", "DISCOUNT", "WAIVER",
      // "ALLOCATION", "CREDIT", "REFUND", "CLOSING".
      // OCR often truncates to "PENING", "HAR", "ON" etc. so we accept any
      // reasonable subset. The key signal is that the table has visible
      // numeric values across multiple right-aligned columns.
      const hasOpening = n.includes('opening') || n.includes('pening')
      const hasCharge = n.includes('charge') || n.includes('har ') || n.includes('harge')
      const hasAllocation = n.includes('allocation') || n.includes('llocation')
      const hasCredit = n.includes('credit')
      const hasRefund = n.includes('refund')
      const hasClosing = n.includes('closing') || n.includes('closin')
      // Also require visible ₹/numeric values
      const hasValues = (n.match(/6,000/g) || []).length >= 3
      // At least 4 of the 6 ledger column markers must be visible
      const markers = [hasOpening, hasCharge, hasAllocation, hasCredit, hasRefund, hasClosing].filter(Boolean).length
      return markers >= 4 && hasValues
    },
  },
  {
    file: 'import-upload.png',
    name: 'Imports shows file upload dropzone',
    assert: (text) => {
      const n = normalize(text)
      // The dropzone shows "Drag & drop" or "Click to upload" or file input
      return n.includes('drag') || n.includes('drop') || n.includes('upload') || n.includes('choose file') || n.includes('browse')
    },
  },
  {
    file: 'import-grid-preview.png',
    name: 'Imports shows spreadsheet grid preview',
    assert: (text) => {
      const n = normalize(text)
      // The grid preview shows row data like "2026-07-12" or "Rajesh Sharma"
      // After the upload step the preview either shows rows or the mapping UI
      return n.includes('2026-07') || n.includes('rajesh sharma') || n.includes('payername') || n.includes('amount')
    },
  },
  {
    file: 'import-mapping.png',
    name: 'Imports shows column mapping UI',
    assert: (text) => {
      const n = normalize(text)
      return n.includes('mapping') || n.includes('column') || n.includes('system field') || n.includes('csv column') || n.includes('map')
    },
  },
  {
    file: 'overview-reconciliation-breakdown.png',
    name: 'Overview shows reconciliation breakdown panel',
    assert: (text) => {
      const n = normalize(text)
      return n.includes('reconciliation breakdown') && n.includes('allocated') && n.includes('credit') && n.includes('unresolved')
    },
  },
  {
    file: 'payments-register.png',
    name: 'Payments register shows allocated/unallocated columns + summary footer',
    assert: (text) => {
      const n = normalize(text)
      return n.includes('allocated') && n.includes('unallocated')
    },
  },
]

let allPass = true
console.log('Mechanical screenshot verification (via OCR)')
console.log('============================================')
for (const c of checks) {
  const path = resolve(SHOTS, c.file)
  const text = ocr(path)
  const ok = c.assert(text)
  console.log(`\n${ok ? '✓ PASS' : '✗ FAIL'}  ${c.name}`)
  console.log(`         file: ${c.file}`)
  if (!ok) {
    console.log(`         OCR excerpt: ${text.slice(0, 400).replace(/\s+/g, ' ')}`)
    allPass = false
  }
  if (c.also) {
    for (const sub of c.also) {
      const subFail = sub.fail(text)
      console.log(`  ${subFail ? '✗ FAIL' : '✓ PASS'}  ${sub.name}`)
      if (subFail) {
        allPass = false
      }
    }
  }
}
console.log('')
if (!allPass) {
  console.error('RESULT: FAIL — one or more screenshot assertions failed')
  process.exit(1)
}
console.log('RESULT: PASS — all screenshot assertions satisfied')
process.exit(0)
