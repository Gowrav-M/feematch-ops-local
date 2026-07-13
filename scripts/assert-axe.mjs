// @ts-nocheck
/**
 * Assertion script: fails (exit 1) unless the axe-results.json passes
 * every required invariant.
 *
 * Usage: node scripts/assert-axe.mjs <path-to-axe-results.json>
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const path = process.argv[2] || '/home/z/my-project/release/frontend-final-v2/qa/accessibility/axe-results.json'
const abs = resolve(path)
const raw = readFileSync(abs, 'utf-8')
const r = JSON.parse(raw)

const checks = [
  ['requestedScans === 23', r.requestedScans === 23, `got ${r.requestedScans}`],
  ['successfulScans === 23', r.successfulScans === 23, `got ${r.successfulScans}`],
  ['failedScans === 0', r.failedScans === 0, `got ${r.failedScans}`],
  ['summary.critical === 0', r.summary.critical === 0, `got ${r.summary.critical}`],
  ['summary.serious === 0', r.summary.serious === 0, `got ${r.summary.serious}`],
  ['summary.moderate === 0', r.summary.moderate === 0, `got ${r.summary.moderate}`],
  ['summary.minor === 0', r.summary.minor === 0, `got ${r.summary.minor}`],
]

let allPass = true
console.log(`File: ${abs}`)
console.log(`Timestamp: ${r.timestamp}`)
console.log(`Summary: ${JSON.stringify(r.summary)}`)
console.log(`Scans: requested=${r.requestedScans} successful=${r.successfulScans} failed=${r.failedScans}`)
console.log('')
console.log('Assertions:')
for (const [name, ok, detail] of checks) {
  console.log(`  ${ok ? '✓ PASS' : '✗ FAIL'}  ${name}${ok ? '' : ' (' + detail + ')'}`)
  if (!ok) allPass = false
}
console.log('')
if (!allPass) {
  console.error('RESULT: FAIL — one or more assertions failed')
  process.exit(1)
}
console.log('RESULT: PASS — all assertions satisfied')
process.exit(0)
