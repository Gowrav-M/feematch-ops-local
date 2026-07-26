import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOrganisationContext, requirePermission } from '@/lib/org-context'
import { handleApiError } from '@/lib/api-handler'
import { toFinancialContext, confirmPaymentMatch, allocatePayment, financialHandleError } from '@/lib/financial'
import { persistSuggestions } from '@/lib/matching'
import { serialize, num } from '@/lib/session'

export const dynamic = 'force-dynamic'

/**
 * Batch auto-confirm high-confidence matches.
 *
 * Checkpoint 3: delegates match confirmation and allocation to the
 * financial service layer. The route no longer creates PaymentMatch or
 * PaymentAllocation rows directly.
 */
export async function POST(req: Request) {
  try {
    const ctx = await requireOrganisationContext()
    requirePermission(ctx, 'payments.reconcile')
    const fctx = toFinancialContext(ctx)
    const body = await req.json().catch(() => ({})) as { threshold?: number }
    const threshold = Math.min(99, Math.max(80, body.threshold || 95))

    const unmatched = await db.payment.findMany({
      where: { organizationId: ctx.organizationId, status: 'unmatched' },
      take: 200,
    })

    const results: { paymentId: string; studentId: string; studentName: string; score: number; success: boolean; error?: string }[] = []

    for (const payment of unmatched) {
      try {
        const suggestions = await persistSuggestions(payment.id, ctx.organizationId)
        const top = suggestions[0]
        if (!top || top.score < threshold) continue
        if (top.requiresReview) continue

        if (payment.utr) {
          const dup = await db.payment.findFirst({
            where: { organizationId: ctx.organizationId, utr: payment.utr, status: 'matched', id: { not: payment.id } },
          })
          if (dup) {
            results.push({ paymentId: payment.id, studentId: top.studentId, studentName: top.studentName, score: top.score, success: false, error: 'duplicate UTR' })
            continue
          }
        }

        const matchResult = await confirmPaymentMatch(fctx, {
          paymentId: payment.id, studentId: top.studentId,
          note: `Batch auto-confirmed (score ${top.score})`,
        })
        if (!matchResult.ok) {
          results.push({ paymentId: payment.id, studentId: top.studentId, studentName: top.studentName, score: top.score, success: false, error: matchResult.error.message })
          continue
        }

        const fi = await db.feeInstance.findFirst({
          where: { organizationId: ctx.organizationId, studentId: top.studentId, status: { in: ['due', 'partial', 'overdue'] } },
          orderBy: { dueDate: 'asc' },
        })
        if (fi) {
          const allocResult = await allocatePayment(fctx, {
            paymentId: payment.id, studentId: top.studentId,
            feeInstanceId: fi.id, amount: num(payment.amount),
          })
          if (!allocResult.ok) {
            results.push({ paymentId: payment.id, studentId: top.studentId, studentName: top.studentName, score: top.score, success: false, error: allocResult.error.message })
            continue
          }
        }

        await db.exception.updateMany({
          where: { paymentId: payment.id, organizationId: ctx.organizationId, status: { in: ['open', 'in_progress'] } },
          data: { status: 'resolved' },
        })

        results.push({ paymentId: payment.id, studentId: top.studentId, studentName: top.studentName, score: top.score, success: true })
      } catch (e) {
        results.push({ paymentId: payment.id, studentId: '', studentName: '', score: 0, success: false, error: (e as Error).message })
      }
    }

    const confirmed = results.filter((r) => r.success).length
    const skipped = results.filter((r) => !r.success).length

    return NextResponse.json(serialize({ ok: true, confirmed, skipped, total: results.length, threshold, results }))
  } catch (e) {
    const r = financialHandleError(e) ?? handleApiError(e)
    if (r) return r
    throw e
  }
}

/** Preview: count how many payments would be auto-confirmed at a given threshold. */
export async function GET(req: Request) {
  try {
    const ctx = await requireOrganisationContext()
    const url = new URL(req.url)
    const threshold = Math.min(99, Math.max(80, Number(url.searchParams.get('threshold') || 95)))

    const unmatched = await db.payment.findMany({
      where: { organizationId: ctx.organizationId, status: 'unmatched' },
      take: 200,
    })

    let eligible = 0
    const candidates: { paymentId: string; payerName: string | null; amount: number; studentName: string; score: number }[] = []

    for (const payment of unmatched) {
      const suggestions = await persistSuggestions(payment.id, ctx.organizationId)
      const top = suggestions[0]
      if (top && top.score >= threshold && !top.requiresReview) {
        eligible++
        candidates.push({ paymentId: payment.id, payerName: payment.payerName, amount: num(payment.amount), studentName: top.studentName, score: top.score })
      }
    }

    return NextResponse.json(serialize({ threshold, eligible, total: unmatched.length, candidates: candidates.slice(0, 20) }))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
