import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOrganisationContext, requirePermission } from '@/lib/org-context'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

/**
 * GET /api/reconciliation/cases/[id]/fee-suggestions — retrieve fee-instance
 * suggestions for the top candidate of a case.
 *
 * A fee-instance suggestion is informational only — it does not create an
 * allocation.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireOrganisationContext()
    requirePermission(ctx, 'reconciliation.view')
    const { id } = await params

    const reconciliationCase = await db.reconciliationCase.findFirst({
      where: { id, organizationId: ctx.organizationId },
      include: {
        candidates: {
          where: { invalidatedAt: null, rank: 1 },
          take: 1,
          include: {
            student: {
              include: {
                feeInstances: {
                  where: { status: { in: ['due', 'partial', 'overdue'] } },
                },
              },
            },
          },
        },
        payment: { select: { amount: true } },
      },
    })

    if (!reconciliationCase) {
      return NextResponse.json(
        { ok: false, error: { code: 'NOT_FOUND', message: 'Reconciliation case not found' } },
        { status: 404 },
      )
    }

    const topCandidate = reconciliationCase.candidates[0]
    if (!topCandidate) {
      return NextResponse.json({
        ok: true,
        data: { suggestion: null, explanation: 'No candidates available for this case.' },
      })
    }

    const paymentAmount = Number(reconciliationCase.payment.amount.toString())
    const openFees = topCandidate.student.feeInstances.map(fi => ({
      id: fi.id,
      description: fi.description,
      outstanding: Number(fi.amount.toString()) - Number(fi.paidAmount.toString()) - Number(fi.discount.toString()) - Number(fi.scholarship.toString()) - Number(fi.waiver.toString()),
      dueDate: fi.dueDate,
    })).sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())

    if (openFees.length === 0) {
      return NextResponse.json({
        ok: true,
        data: {
          suggestion: {
            type: 'no_open_fee',
            explanation: 'Student has no open fee instances. Payment will remain unallocated.',
          },
        },
      })
    }

    const exactFit = openFees.find(fi => fi.outstanding === paymentAmount)
    if (exactFit) {
      return NextResponse.json({
        ok: true,
        data: {
          suggestion: {
            type: 'exact_fit',
            feeInstanceId: exactFit.id,
            description: exactFit.description,
            outstanding: exactFit.outstanding,
            explanation: `Payment amount exactly matches the outstanding balance for "${exactFit.description}".`,
          },
        },
      })
    }

    const firstFee = openFees[0]
    if (paymentAmount < firstFee.outstanding) {
      return NextResponse.json({
        ok: true,
        data: {
          suggestion: {
            type: 'partial_payment',
            feeInstanceId: firstFee.id,
            description: firstFee.description,
            outstanding: firstFee.outstanding,
            explanation: `Payment of ₹${paymentAmount} is a partial payment for "${firstFee.description}" (outstanding: ₹${firstFee.outstanding}).`,
          },
        },
      })
    }

    const totalOpen = openFees.reduce((sum, fi) => sum + fi.outstanding, 0)
    if (openFees.length > 1 && paymentAmount > firstFee.outstanding && paymentAmount <= totalOpen) {
      return NextResponse.json({
        ok: true,
        data: {
          suggestion: {
            type: 'split_payment',
            feeInstanceId: firstFee.id,
            description: `${openFees.length} open fees`,
            outstanding: totalOpen,
            explanation: `Payment of ₹${paymentAmount} can be split across ${openFees.length} open fees (total outstanding: ₹${totalOpen}).`,
          },
        },
      })
    }

    if (paymentAmount > totalOpen) {
      return NextResponse.json({
        ok: true,
        data: {
          suggestion: {
            type: 'surplus_credit',
            feeInstanceId: firstFee.id,
            description: openFees.length > 1 ? `${openFees.length} open fees` : firstFee.description,
            outstanding: totalOpen,
            explanation: `Payment of ₹${paymentAmount} exceeds total outstanding ₹${totalOpen}. Surplus of ₹${paymentAmount - totalOpen} will become student credit.`,
          },
        },
      })
    }

    return NextResponse.json({
      ok: true,
      data: { suggestion: null, explanation: 'No fee-instance suggestion available.' },
    })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
