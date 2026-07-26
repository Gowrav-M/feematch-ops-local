import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOrganisationContext, requirePermission } from '@/lib/org-context'
import { handleApiError } from '@/lib/api-handler'
import { toFinancialContext, reverseAllocation, toNextResponse, financialHandleError } from '@/lib/financial'

export const dynamic = 'force-dynamic'

/**
 * Undo the most recent confirmed match on a payment.
 *
 * Checkpoint 3: delegates allocation reversal to the financial service
 * layer (reverseAllocation). The match row is marked `rejected` (preserved
 * for audit); the payment status is recalculated by the service layer.
 *
 * The 5-minute safety window is preserved from Checkpoint 2.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireOrganisationContext()
    requirePermission(ctx, 'payments.reconcile')
    const fctx = toFinancialContext(ctx)
    const { id } = await params

    const payment = await db.payment.findFirst({
      where: { id, organizationId: ctx.organizationId },
      include: {
        matches: {
          where: { status: 'confirmed' },
          include: { allocations: true },
          orderBy: { confirmedAt: 'desc' },
          take: 1,
        },
      },
    })
    if (!payment) {
      return NextResponse.json(
        { ok: false, error: { code: 'NOT_FOUND_PAYMENT', message: 'Payment not found' } },
        { status: 404 }
      )
    }

    const match = payment.matches[0]
    if (!match) {
      return NextResponse.json(
        { ok: false, error: { code: 'VALIDATION_FAILED', message: 'No confirmed match to undo' } },
        { status: 400 }
      )
    }

    // Safety: only allow undo within 5 minutes of confirmation
    if (match.confirmedAt) {
      const ageMs = Date.now() - new Date(match.confirmedAt).getTime()
      if (ageMs > 5 * 60 * 1000) {
        return NextResponse.json(
          { ok: false, error: { code: 'VALIDATION_FAILED', message: 'Undo window expired (5 minutes)' } },
          { status: 400 }
        )
      }
    }

    // Reverse each allocation via the financial service layer.
    const reversalIds: string[] = []
    for (const alloc of match.allocations) {
      const r = await reverseAllocation(fctx, {
        allocationId: alloc.id,
        reason: `Undo match ${match.id}`,
      })
      if (!r.ok) return toNextResponse(r)
      reversalIds.push(r.data.reversalId)
    }

    // Mark the match as rejected (preserve the row for audit).
    await db.paymentMatch.update({
      where: { id: match.id },
      data: { status: 'rejected' },
    })

    // Reopen exceptions
    await db.exception.updateMany({
      where: { paymentId: payment.id, organizationId: ctx.organizationId },
      data: { status: 'open' },
    })

    return NextResponse.json({
      ok: true,
      data: { undoneMatchId: match.id, reversals: reversalIds },
    })
  } catch (e) {
    const r = financialHandleError(e) ?? handleApiError(e)
    if (r) return r
    throw e
  }
}
