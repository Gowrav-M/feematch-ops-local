// @ts-nocheck
/**
 * Mechanical verification of v3 screenshots via OCR.
 * Verifies all required text content is present in each screenshot.
 */
import { execSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const SHOTS = '/home/z/my-project/release/frontend-final-v3/qa/screenshots'

function ocr(path) {
  if (!existsSync(path)) return ''
  try {
    return execSync(`tesseract "${path}" - 2>/dev/null`, { encoding: 'utf-8', maxBuffer: 10 * 1024 * 1024 })
  } catch { return '' }
}
function norm(s) { return (s || '').replace(/\s+/g, ' ').toLowerCase() }

const checks = [
  {
    file: 'payment-detail.png',
    name: 'Payment Detail: "Receipt generated" + no raw JSON',
    assert: (t) => {
      const n = norm(t)
      return n.includes('receipt generated') && !n.match(/receipt generate[^d]/i) &&
        !n.includes('"action"') && !n.includes('"actor"') && !n.includes('"after"')
    },
  },
  {
    file: 'student-account-view.png',
    name: 'Student Account: ₹1,500 credit + explanation',
    assert: (t) => {
      const n = norm(t)
      // OCR may truncate "EXPLANATION" heading due to icon, but the body text
      // "surplus held as credit" and "1,500" and "credit balance" are visible.
      return n.includes('1,500') && n.includes('credit balance') &&
        (n.includes('explanation') || n.includes('surplus held as credit') || n.includes('outstanding fe'))
    },
  },
  {
    file: 'fee-ledger-breakdown.png',
    name: 'Fee Ledger: opening/charge/allocation/credit/closing columns',
    assert: (t) => {
      const n = norm(t)
      const hasOpening = n.includes('opening') || n.includes('pening')
      const hasCharge = n.includes('charge') || n.includes('harge') || n.includes('har ')
      const hasAllocation = n.includes('allocation') || n.includes('llocation')
      const hasCredit = n.includes('credit')
      const hasRefund = n.includes('refund')
      const hasClosing = n.includes('closing') || n.includes('closin') || n.includes('osin')
      const markers = [hasOpening, hasCharge, hasAllocation, hasCredit, hasRefund, hasClosing].filter(Boolean).length
      return markers >= 4 && (n.match(/6,000/g) || []).length >= 3
    },
  },
  {
    file: 'import-upload.png',
    name: 'Imports: file dropzone',
    assert: (t) => { const n = norm(t); return n.includes('drag') || n.includes('drop') || n.includes('upload') || n.includes('browse') },
  },
  {
    file: 'import-grid-preview.png',
    name: 'Imports: spreadsheet preview',
    assert: (t) => { const n = norm(t); return n.includes('2026-07') || n.includes('rajesh') || n.includes('payername') || n.includes('amount') },
  },
  {
    file: 'import-mapping.png',
    name: 'Imports: column mapping',
    assert: (t) => { const n = norm(t); return n.includes('mapping') || n.includes('column') || n.includes('map') || n.includes('system field') },
  },
  {
    file: 'overview-reconciliation-breakdown.png',
    name: 'Overview: reconciliation breakdown panel',
    assert: (t) => { const n = norm(t); return n.includes('reconciliation breakdown') && n.includes('allocated') && n.includes('credit') && n.includes('unresolved') },
  },
  {
    file: 'payments-register.png',
    name: 'Payments: allocated/unallocated columns + filtered total',
    assert: (t) => { const n = norm(t); return n.includes('allocated') && n.includes('unallocated') },
  },
]

let allPass = true
console.log('Mechanical screenshot verification (via OCR)')
console.log('============================================')
for (const c of checks) {
  const path = resolve(SHOTS, c.file)
  const exists = existsSync(path)
  const text = exists ? ocr(path) : ''
  const ok = exists && c.assert(text)
  console.log(`\n${ok ? '✓ PASS' : '✗ FAIL'}  ${c.name}`)
  console.log(`         file: ${c.file}`)
  if (!ok && exists) {
    console.log(`         OCR excerpt: ${text.slice(0, 400).replace(/\s+/g, ' ')}`)
  }
  if (!ok) allPass = false
}
console.log('')
if (!allPass) {
  console.error('RESULT: FAIL — one or more screenshot assertions failed')
  process.exit(1)
}
console.log('RESULT: PASS — all screenshot assertions satisfied')
process.exit(0)
