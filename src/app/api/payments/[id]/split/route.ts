import { NextResponse } from 'next/server'
import { requireOrganisationContext, requirePermission } from '@/lib/org-context'
import { handleApiError } from '@/lib/api-handler'
import { toFinancialContext, confirmPaymentMatch, splitPayment, toNextResponse, financialHandleError } from '@/lib/financial'

export const dynamic = 'force-dynamic'

/**
 * Split a payment across two or more fee instances.
 * Checkpoint 3: delegates to the financial service layer (splitPayment).
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireOrganisationContext()
    requirePermission(ctx, 'payments.reconcile')
    const fctx = toFinancialContext(ctx)
    const { id } = await params
    const body = await req.json() as {
      studentId: string
      allocations: { feeInstanceId: string; amount: number }[]
      note?: string
      idempotencyKey?: string
    }

    // Confirm the match first.
    const matchResult = await confirmPaymentMatch(fctx, {
      paymentId: id,
      studentId: body.studentId,
      note: body.note,
      idempotencyKey: body.idempotencyKey ? `${body.idempotencyKey}:match` : undefined,
    })
    if (!matchResult.ok) return toNextResponse(matchResult)

    const splitResult = await splitPayment(fctx, {
      paymentId: id,
      studentId: body.studentId,
      allocations: body.allocations,
      idempotencyKey: body.idempotencyKey ? `${body.idempotencyKey}:split` : undefined,
      note: body.note,
    })
    if (!splitResult.ok) return toNextResponse(splitResult)

    return NextResponse.json({
      ok: true,
      data: { matchId: matchResult.data.matchId, split: splitResult.data },
    })
  } catch (e) {
    const r = financialHandleError(e) ?? handleApiError(e)
    if (r) return r
    throw e
  }
}
