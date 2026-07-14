/**
 * Fee Ledger calculation module.
 *
 * Single source of truth for fee-instance ledger math.
 *
 * CONVENTION (used everywhere):
 *   Positive balance = student owes money (outstanding)
 *   Negative balance = student has credit (overpayment held)
 *
 * FORMULA:
 *   closing = opening
 *           + charges
 *           - discounts
 *           - waivers
 *           - payment allocations
 *           + refunds
 *
 * The "credit" column is INFORMATIONAL ONLY — it shows the overpayment
 * portion of the allocation (allocation above the net charge). It is NOT
 * subtracted separately because the allocation already includes it.
 * Subtracting both allocation and credit would double-count the overpayment.
 *
 * Example (Case C — existing credit carried forward):
 *   opening = -1500, charge = 6000, allocation = 6000
 *   closing = -1500 + 6000 - 0 - 0 - 6000 + 0 = -1500  (credit preserved)
 *
 * Example (Case G — overpayment this period):
 *   opening = 0, charge = 6000, allocation = 7500
 *   credit (display only) = 7500 - 6000 = 1500
 *   closing = 0 + 6000 - 0 - 0 - 7500 + 0 = -1500  (credit created)
 *
 * We never silently convert negative balances to zero.
 */

export interface LedgerRow {
  opening: number
  charge: number
  discount: number
  waiver: number
  allocation: number
  credit: number
  refund: number
  closing: number
}

/**
 * Compute a single ledger row from raw fee-instance fields plus an
 * opening balance (carried forward from the previous instance for the
 * same student, or 0 for the first instance).
 */
export function computeLedgerRow(input: {
  amount: number
  discount: number
  scholarship: number
  waiver: number
  paidAmount: number
  refundAmount: number
  opening: number
}): LedgerRow {
  const { amount, discount, scholarship, waiver, paidAmount, refundAmount, opening } = input
  const charge = amount
  const combinedDiscount = discount
  const combinedWaiver = waiver + scholarship
  const allocation = paidAmount
  // Credit = overpayment portion (display only, NOT subtracted again).
  const netChargeAfterAdj = Math.max(0, amount - discount - scholarship - waiver)
  const credit = Math.max(0, paidAmount - netChargeAfterAdj)
  const refund = refundAmount
  // THE corrected formula — opening is included, credit is NOT subtracted
  // (it is already part of allocation).
  const closing =
    opening
    + charge
    - combinedDiscount
    - combinedWaiver
    - allocation
    + refund
  return { opening, charge, discount: combinedDiscount, waiver: combinedWaiver, allocation, credit, refund, closing }
}

/**
 * Compute the running opening balance for each instance in a list, sorted
 * chronologically per student. opening[N] = closing[N-1] for the same student.
 */
export function computeOpeningBalances<T extends {
  id: string
  studentId: string
  amount: number
  discount: number
  scholarship: number
  waiver: number
  paidAmount: number
  refundAmount: number
  dueDate: string
}>(instances: T[]): Map<string, number> {
  const byStudent = new Map<string, T[]>()
  for (const fi of instances) {
    const sid = fi.studentId || '_unknown'
    if (!byStudent.has(sid)) byStudent.set(sid, [])
    byStudent.get(sid)!.push(fi)
  }
  for (const arr of byStudent.values()) {
    arr.sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime())
  }
  const openingMap = new Map<string, number>()
  for (const arr of byStudent.values()) {
    let prevClosing = 0
    for (const fi of arr) {
      openingMap.set(fi.id, prevClosing)
      // Use computeLedgerRow so the chained closing includes opening.
      const row = computeLedgerRow({
        amount: fi.amount,
        discount: fi.discount,
        scholarship: fi.scholarship,
        waiver: fi.waiver,
        paidAmount: fi.paidAmount,
        refundAmount: fi.refundAmount,
        opening: prevClosing,
      })
      prevClosing = row.closing
    }
  }
  return openingMap
}

/**
 * Human-readable label for a closing balance.
 *   positive → "Outstanding ₹X"
 *   zero     → "Settled"
 *   negative → "Credit ₹X" (displays absolute value)
 */
export function closingBalanceLabel(closing: number, inr: (n: number) => string): string {
  if (closing > 0) return `Outstanding ${inr(closing)}`
  if (closing < 0) return `Credit ${inr(Math.abs(closing))}`
  return 'Settled'
}
