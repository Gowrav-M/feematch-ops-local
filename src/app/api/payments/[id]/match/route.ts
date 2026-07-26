import { NextResponse } from 'next/server'
import { requireOrganisationContext, requirePermission } from '@/lib/org-context'
import { handleApiError } from '@/lib/api-handler'
import { toFinancialContext, confirmPaymentMatch, allocatePayment, splitPayment, toNextResponse, financialHandleError } from '@/lib/financial'

export const dynamic = 'force-dynamic'

/**
 * Confirm a payment→student match and optionally allocate to fee instance(s).
 *
 * Checkpoint 3: delegates to the financial service layer. The route no
 * longer creates PaymentMatch / PaymentAllocation rows directly — that's
 * the service layer's job (inside a transaction with audit + invariants).
 *
 * Body:
 *   { studentId, allocations?: [{feeInstanceId, amount}], note?, idempotencyKey? }
 *
 * Behaviour:
 *   - If `allocations` has 0 or 1 entries → confirmPaymentMatch + allocatePayment
 *   - If `allocations` has >1 entries     → confirmPaymentMatch + splitPayment
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireOrganisationContext()
    requirePermission(ctx, 'payments.reconcile')
    const fctx = toFinancialContext(ctx)
    const { id } = await params
    const body = await req.json() as {
      studentId: string
      allocations?: { feeInstanceId: string; amount: number }[]
      note?: string
      idempotencyKey?: string
    }

    // 1. Confirm the match (payment → student).
    const matchResult = await confirmPaymentMatch(fctx, {
      paymentId: id,
      studentId: body.studentId,
      note: body.note,
      idempotencyKey: body.idempotencyKey ? `${body.idempotencyKey}:match` : undefined,
    })
    if (!matchResult.ok) return toNextResponse(matchResult)

    // 2. Allocate (if requested).
    if (body.allocations && body.allocations.length > 0) {
      if (body.allocations.length === 1) {
        const a = body.allocations[0]
        const allocResult = await allocatePayment(fctx, {
          paymentId: id,
          studentId: body.studentId,
          feeInstanceId: a.feeInstanceId,
          amount: a.amount,
          idempotencyKey: body.idempotencyKey ? `${body.idempotencyKey}:alloc` : undefined,
        })
        if (!allocResult.ok) return toNextResponse(allocResult)
        return NextResponse.json({ ok: true, data: { matchId: matchResult.data.matchId, allocation: allocResult.data } })
      }
      // Multiple allocations → splitPayment.
      const splitResult = await splitPayment(fctx, {
        paymentId: id,
        studentId: body.studentId,
        allocations: body.allocations,
        idempotencyKey: body.idempotencyKey ? `${body.idempotencyKey}:split` : undefined,
        note: body.note,
      })
      if (!splitResult.ok) return toNextResponse(splitResult)
      return NextResponse.json({ ok: true, data: { matchId: matchResult.data.matchId, split: splitResult.data } })
    }

    return NextResponse.json({ ok: true, data: { matchId: matchResult.data.matchId } })
  } catch (e) {
    const r = financialHandleError(e) ?? handleApiError(e)
    if (r) return r
    throw e
  }
}
