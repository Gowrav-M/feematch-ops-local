import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOrganisationContext, requirePermission } from '@/lib/org-context'
import { handleApiError } from '@/lib/api-handler'
import {
  toFinancialContext,
  markPaymentDuplicate,
  unmarkPaymentDuplicate,
  issueRefund,
  toNextResponse,
  financialHandleError,
} from '@/lib/financial'

export const dynamic = 'force-dynamic'

/**
 * Generic payment action endpoint.
 *
 * Checkpoint 3: financial mutations (duplicate marking, refunds) delegate
 * to the financial service layer. Non-financial actions (note, status
 * changes that don't affect money) remain inline but still go through
 * the audit helper.
 *
 * Supported actions:
 *   - mark_duplicate    → markPaymentDuplicate (requires originalPaymentId)
 *   - unmark_duplicate  → unmarkPaymentDuplicate
 *   - refund            → issueRefund (requires amount, reason)
 *   - unresolved        → inline status update (no financial impact)
 *   - note              → inline notes update
 *   - request_info      → inline status + notes
 *   - reject_match      → inline match-suggestion rejection
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireOrganisationContext()
    const fctx = toFinancialContext(ctx)
    const { id } = await params
    const body = await req.json() as {
      action: string
      note?: string
      amount?: number
      reason?: string
      originalPaymentId?: string
      idempotencyKey?: string
    }

    const payment = await db.payment.findFirst({
      where: { id, organizationId: ctx.organizationId },
    })
    if (!payment) {
      return NextResponse.json(
        { ok: false, error: { code: 'NOT_FOUND_PAYMENT', message: 'Payment not found' } },
        { status: 404 }
      )
    }

    switch (body.action) {
      case 'mark_duplicate': {
        requirePermission(ctx, 'payments.reconcile')
        if (!body.originalPaymentId) {
          return NextResponse.json(
            { ok: false, error: { code: 'VALIDATION_FAILED', message: 'originalPaymentId is required' } },
            { status: 400 }
          )
        }
        const r = await markPaymentDuplicate(fctx, {
          paymentId: payment.id,
          originalPaymentId: body.originalPaymentId,
          reason: body.reason ?? body.note ?? 'marked via action endpoint',
          idempotencyKey: body.idempotencyKey,
        })
        return toNextResponse(r)
      }
      case 'unmark_duplicate': {
        requirePermission(ctx, 'payments.reconcile')
        const r = await unmarkPaymentDuplicate(fctx, {
          paymentId: payment.id,
          reason: body.reason ?? body.note ?? 'unmarked via action endpoint',
          idempotencyKey: body.idempotencyKey,
        })
        return toNextResponse(r)
      }
      case 'refund': {
        requirePermission(ctx, 'refunds.issue')
        if (!body.amount || !body.reason) {
          return NextResponse.json(
            { ok: false, error: { code: 'VALIDATION_FAILED', message: 'amount and reason are required for refund' } },
            { status: 400 }
          )
        }
        const r = await issueRefund(fctx, {
          paymentId: payment.id,
          amount: body.amount,
          reason: body.reason,
          idempotencyKey: body.idempotencyKey,
        })
        return toNextResponse(r)
      }
      case 'unresolved': {
        requirePermission(ctx, 'payments.reconcile')
        await db.payment.update({
          where: { id: payment.id },
          data: { status: 'unresolved', notes: body.note ?? payment.notes },
        })
        break
      }
      case 'note': {
        await db.payment.update({
          where: { id: payment.id },
          data: { notes: body.note ?? payment.notes },
        })
        break
      }
      case 'request_info': {
        requirePermission(ctx, 'payments.reconcile')
        await db.payment.update({
          where: { id: payment.id },
          data: {
            status: 'unresolved',
            notes: body.note ? `${payment.notes ?? ''}\n[info requested] ${body.note}` : payment.notes,
          },
        })
        break
      }
      case 'reject_match': {
        requirePermission(ctx, 'payments.reconcile')
        await db.matchSuggestion.updateMany({
          where: { paymentId: payment.id, organizationId: ctx.organizationId, status: 'pending' },
          data: { status: 'rejected' },
        })
        break
      }
      default:
        return NextResponse.json(
          { ok: false, error: { code: 'VALIDATION_FAILED', message: `unknown action: ${body.action}` } },
          { status: 400 }
        )
    }

    return NextResponse.json({ ok: true, data: { id: payment.id, action: body.action } })
  } catch (e) {
    const r = financialHandleError(e) ?? handleApiError(e)
    if (r) return r
    throw e
  }
}
