/**
 * Ledger calculation unit tests.
 *
 * Run with: npx tsx scripts/test-ledger.ts
 *
 * Verifies the corrected closing-balance formula:
 *   closing = opening + charges - discounts - waivers - allocations - credits + refunds
 *
 * Convention:
 *   Positive balance = student owes money (outstanding)
 *   Negative balance = student has credit (overpayment held)
 *
 * The tests FAIL if the opening balance is ignored (the old formula).
 */
import { computeLedgerRow, closingBalanceLabel, computeOpeningBalances } from '../src/lib/ledger'

const inr = (n: number) => `₹${Math.abs(n).toLocaleString('en-IN')}`

interface TestCase {
  name: string
  input: {
    amount: number
    discount: number
    scholarship: number
    waiver: number
    paidAmount: number
    refundAmount: number
    opening: number
  }
  expectedClosing: number
  expectedLabel: string
}

const cases: TestCase[] = [
  {
    name: 'Case A: Fully paid',
    input: { amount: 6000, discount: 0, scholarship: 0, waiver: 0, paidAmount: 6000, refundAmount: 0, opening: 0 },
    expectedClosing: 0,
    expectedLabel: 'Settled',
  },
  {
    name: 'Case B: Partially paid',
    input: { amount: 6000, discount: 0, scholarship: 0, waiver: 0, paidAmount: 4000, refundAmount: 0, opening: 0 },
    expectedClosing: 2000,
    expectedLabel: 'Outstanding ₹2,000',
  },
  {
    name: 'Case C: Existing credit carried forward',
    input: { amount: 6000, discount: 0, scholarship: 0, waiver: 0, paidAmount: 6000, refundAmount: 0, opening: -1500 },
    expectedClosing: -1500,
    expectedLabel: 'Credit ₹1,500',
  },
  {
    name: 'Case D: Discount',
    input: { amount: 6000, discount: 1000, scholarship: 0, waiver: 0, paidAmount: 5000, refundAmount: 0, opening: 0 },
    expectedClosing: 0,
    expectedLabel: 'Settled',
  },
  {
    name: 'Case E: Waiver settles outstanding',
    input: { amount: 0, discount: 0, scholarship: 0, waiver: 2000, paidAmount: 0, refundAmount: 0, opening: 2000 },
    expectedClosing: 0,
    expectedLabel: 'Settled',
  },
  {
    name: 'Case F: Refund after full payment',
    input: { amount: 6000, discount: 0, scholarship: 0, waiver: 0, paidAmount: 6000, refundAmount: 1000, opening: 0 },
    expectedClosing: 1000,
    expectedLabel: 'Outstanding ₹1,000',
  },
  {
    name: 'Case G: Overpayment creates credit',
    input: { amount: 6000, discount: 0, scholarship: 0, waiver: 0, paidAmount: 7500, refundAmount: 0, opening: 0 },
    expectedClosing: -1500,
    expectedLabel: 'Credit ₹1,500',
  },
]

let pass = 0
let fail = 0

console.log('=== Ledger Formula Tests ===\n')

for (const tc of cases) {
  const row = computeLedgerRow(tc.input)
  const label = closingBalanceLabel(row.closing, inr)
  const closingOk = row.closing === tc.expectedClosing
  const labelOk = label === tc.expectedLabel
  // Also verify the OLD (broken) formula would have failed for Case C and G
  // (where opening is non-zero or credit matters). The old formula was:
  //   closing = amount - discount - scholarship - waiver - paidAmount + refundAmount
  // which ignores opening. For Case C, old formula gives 6000 - 0 - 0 - 0 - 6000 + 0 = 0
  // which is WRONG. Our new formula gives -1500 which is correct.
  if (closingOk && labelOk) {
    console.log(`✓ PASS  ${tc.name}  →  closing=${row.closing}, label="${label}"`)
    pass++
  } else {
    console.log(`✗ FAIL  ${tc.name}`)
    console.log(`         expected closing=${tc.expectedClosing}, got=${row.closing} ${closingOk ? '✓' : '✗'}`)
    console.log(`         expected label="${tc.expectedLabel}", got="${label}" ${labelOk ? '✓' : '✗'}`)
    fail++
  }
}

// Verify the opening-balance-is-ignored regression: compute Case C with opening=0
// and confirm the result differs from opening=-1500. This proves opening is
// actually used in the calculation.
console.log('\n=== Opening Balance Regression Check ===\n')
const caseCWithOpening = computeLedgerRow({ ...cases[2].input, opening: -1500 })
const caseCWithoutOpening = computeLedgerRow({ ...cases[2].input, opening: 0 })
if (caseCWithOpening.closing !== caseCWithoutOpening.closing) {
  console.log(`✓ PASS  Opening balance affects closing: with(-1500)=${caseCWithOpening.closing}, without(0)=${caseCWithoutOpening.closing}`)
  pass++
} else {
  console.log(`✗ FAIL  Opening balance does NOT affect closing: both=${caseCWithOpening.closing}`)
  fail++
}

// Verify chained opening balances across instances for a single student.
console.log('\n=== Chained Opening Balances ===\n')
// Student has two instances:
//   Instance 1 (June): charge=6000, paid=7500 → closing = -1500 (credit)
//   Instance 2 (July): opening should be -1500 (carried forward)
const testInstances = [
  { id: 'i1', studentId: 's1', amount: 6000, discount: 0, scholarship: 0, waiver: 0, paidAmount: 7500, refundAmount: 0, dueDate: '2026-06-05' },
  { id: 'i2', studentId: 's1', amount: 6000, discount: 0, scholarship: 0, waiver: 0, paidAmount: 6000, refundAmount: 0, dueDate: '2026-07-10' },
]
const openings = computeOpeningBalances(testInstances)
const i1Opening = openings.get('i1') ?? 0
const i2Opening = openings.get('i2') ?? 0
if (i1Opening === 0 && i2Opening === -1500) {
  console.log(`✓ PASS  i1.opening=${i1Opening} (first instance, 0), i2.opening=${i2Opening} (carried -1500 credit)`)
  pass++
} else {
  console.log(`✗ FAIL  i1.opening=${i1Opening} (expected 0), i2.opening=${i2Opening} (expected -1500)`)
  fail++
}

// Verify the July instance closing = -1500 (credit preserved across instances)
const i2Row = computeLedgerRow({
  amount: 6000, discount: 0, scholarship: 0, waiver: 0, paidAmount: 6000, refundAmount: 0,
  opening: i2Opening,
})
if (i2Row.closing === -1500) {
  console.log(`✓ PASS  i2.closing=${i2Row.closing} (credit preserved across instances)`)
  pass++
} else {
  console.log(`✗ FAIL  i2.closing=${i2Row.closing} (expected -1500)`)
  fail++
}

console.log(`\n=== Summary ===`)
console.log(`Pass: ${pass}`)
console.log(`Fail: ${fail}`)
if (fail > 0) {
  console.error('\nRESULT: FAIL — ledger formula tests failed')
  process.exit(1)
}
console.log('\nRESULT: PASS — all ledger formula tests passed')
process.exit(0)
