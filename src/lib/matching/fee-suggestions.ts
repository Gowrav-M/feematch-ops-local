/**
 * FeeMatch Ops — Fee-Instance Suggestions (Checkpoint 4B).
 *
 * After identifying a student, optionally suggests fee instances for
 * allocation. A fee-instance suggestion is INFORMATIONAL ONLY — it must
 * not create an allocation.
 *
 * Suggestion types:
 *   - exact_fit: payment amount equals one open fee's outstanding balance
 *   - partial_payment: payment amount < one open fee's outstanding balance
 *   - split_payment: payment amount > one open fee's outstanding balance
 *     (suggests splitting across multiple fees)
 *   - surplus_credit: payment amount > sum of all open fees (surplus → credit)
 *   - no_open_fee: student has no open fee instances
 */
import type { Decimal } from '@prisma/client/runtime/library'
import type { FeeInstanceSuggestion, PaymentForMatching, StudentForMatching } from './types'

export function suggestFeeInstance(
  payment: PaymentForMatching,
  student: StudentForMatching,
): FeeInstanceSuggestion | null {
  const paymentAmount = toNumber(payment.amount)
  if (paymentAmount <= 0) return null

  const openFees = student.feeInstances
    .filter(fi => ['due', 'partial', 'overdue'].includes(fi.status))
    .map(fi => ({
      id: fi.id,
      description: fi.description,
      outstanding: toNumber(fi.amount) - toNumber(fi.paidAmount) - toNumber(fi.discount) - toNumber(fi.scholarship) - toNumber(fi.waiver),
      dueDate: fi.dueDate,
    }))
    .filter(fi => fi.outstanding > 0)
    .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())

  if (openFees.length === 0) {
    return {
      feeInstanceId: '',
      description: '',
      outstandingBalance: 0,
      suggestionType: 'no_open_fee',
      explanation: 'Student has no open fee instances. Payment will remain unallocated.',
    }
  }

  // Check for exact fit
  const exactFit = openFees.find(fi => fi.outstanding === paymentAmount)
  if (exactFit) {
    return {
      feeInstanceId: exactFit.id,
      description: exactFit.description,
      outstandingBalance: exactFit.outstanding,
      suggestionType: 'exact_fit',
      explanation: `Payment amount exactly matches the outstanding balance for "${exactFit.description}".`,
    }
  }

  // Check for partial payment (payment < first open fee)
  const firstFee = openFees[0]
  if (paymentAmount < firstFee.outstanding) {
    return {
      feeInstanceId: firstFee.id,
      description: firstFee.description,
      outstandingBalance: firstFee.outstanding,
      suggestionType: 'partial_payment',
      explanation: `Payment of ₹${paymentAmount} is a partial payment for "${firstFee.description}" (outstanding: ₹${firstFee.outstanding}).`,
    }
  }

  // Check for split payment (payment > first open fee, multiple open fees)
  if (openFees.length > 1 && paymentAmount > firstFee.outstanding) {
    const totalOpen = openFees.reduce((sum, fi) => sum + fi.outstanding, 0)
    if (paymentAmount <= totalOpen) {
      return {
        feeInstanceId: firstFee.id,
        description: `${openFees.length} open fees`,
        outstandingBalance: totalOpen,
        suggestionType: 'split_payment',
        explanation: `Payment of ₹${paymentAmount} can be split across ${openFees.length} open fees (total outstanding: ₹${totalOpen}).`,
      }
    }
    // paymentAmount > totalOpen → surplus credit
    return {
      feeInstanceId: firstFee.id,
      description: `${openFees.length} open fees`,
      outstandingBalance: totalOpen,
      suggestionType: 'surplus_credit',
      explanation: `Payment of ₹${paymentAmount} exceeds total outstanding ₹${totalOpen}. Surplus of ₹${paymentAmount - totalOpen} will become student credit.`,
    }
  }

  // Single open fee, payment > outstanding → surplus credit
  if (paymentAmount > firstFee.outstanding) {
    return {
      feeInstanceId: firstFee.id,
      description: firstFee.description,
      outstandingBalance: firstFee.outstanding,
      suggestionType: 'surplus_credit',
      explanation: `Payment of ₹${paymentAmount} exceeds outstanding ₹${firstFee.outstanding} for "${firstFee.description}". Surplus of ₹${paymentAmount - firstFee.outstanding} will become student credit.`,
    }
  }

  return null
}

function toNumber(v: Decimal | number | string): number {
  if (typeof v === 'number') return v
  if (typeof v === 'string') return Number(v) || 0
  return Number(v.toString())
}
