import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import {requireSession, requireRole, tenant, audit, serialize, ForbiddenError, num } from '@/lib/session'
import { persistSuggestions } from '@/lib/matching'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

/**
 * Batch auto-confirm high-confidence matches.
 * Finds all unmatched payments with a top suggestion scoring >= threshold (default 95),
 * confirms each match, allocates to the top open fee instance, and audit-logs the batch action.
 *
 * Safety: Only processes payments that are unmatched AND have a suggestion >= threshold.
 * Never auto-confirms payments with conflicts or requiresReview flag.
 */
export async function POST(req: Request) {
  try {
    const ctx = await requireSession()
    requireRole(ctx, 'accountant')
    const orgId = tenant(ctx)
    const body = await req.json().catch(() => ({})) as { threshold?: number }
    const threshold = Math.min(99, Math.max(80, body.threshold || 95)) // clamp 80-99, never 100

    // Find all unmatched payments
    const unmatched = await db.payment.findMany({
      where: { organizationId: orgId, status: 'unmatched' },
      take: 200,
    })

    const results: { paymentId: string; studentId: string; studentName: string; score: number; success: boolean; error?: string }[] = []

    for (const payment of unmatched) {
      try {
        // Generate fresh suggestions
        const suggestions = await persistSuggestions(payment.id, orgId)
        const top = suggestions[0]
        if (!top || top.score < threshold) continue
        if (top.requiresReview) continue // skip if review required

        // Check for duplicate UTR
        if (payment.utr) {
          const dup = await db.payment.findFirst({
            where: { organizationId: orgId, utr: payment.utr, status: 'matched', id: { not: payment.id } },
          })
          if (dup) {
            results.push({ paymentId: payment.id, studentId: top.studentId, studentName: top.studentName, score: top.score, success: false, error: 'duplicate UTR' })
            continue
          }
        }

        // Create confirmed match
        const match = await db.paymentMatch.create({
          data: {
            organizationId: orgId, paymentId: payment.id, studentId: top.studentId,
            confirmedBy: ctx.userId, confirmedRole: ctx.role, confirmedAt: new Date(),
            status: 'confirmed', note: `Batch auto-confirmed (score ${top.score})`,
          },
        })

        // Allocate to first open fee instance
        const fi = await db.feeInstance.findFirst({
          where: { organizationId: orgId, studentId: top.studentId, status: { in: ['due', 'partial', 'overdue'] } },
          orderBy: { dueDate: 'asc' },
        })
        if (fi) {
          await db.paymentAllocation.create({
            data: { organizationId: orgId, paymentId: payment.id, paymentMatchId: match.id, feeInstanceId: fi.id, amount: num(payment.amount) },
          })
          const newPaid = num(fi.paidAmount) + num(payment.amount)
          const remaining = num(fi.amount) - num(fi.discount) - num(fi.scholarship) - num(fi.waiver) - newPaid
          await db.feeInstance.update({
            where: { id: fi.id },
            data: { paidAmount: newPaid, status: remaining <= 0 ? 'paid' : 'partial' },
          })
        }

        await db.payment.update({ where: { id: payment.id }, data: { status: 'matched' } })
        await db.matchSuggestion.updateMany({ where: { paymentId: payment.id, studentId: top.studentId, organizationId: orgId }, data: { status: 'confirmed' } })
        await db.matchSuggestion.updateMany({ where: { paymentId: payment.id, organizationId: orgId, status: 'pending' }, data: { status: 'rejected' } })
        await db.exception.updateMany({ where: { paymentId: payment.id, organizationId: orgId, status: { in: ['open', 'in_progress'] } }, data: { status: 'resolved' } })

        results.push({ paymentId: payment.id, studentId: top.studentId, studentName: top.studentName, score: top.score, success: true })
      } catch (e) {
        results.push({ paymentId: payment.id, studentId: '', studentName: '', score: 0, success: false, error: (e as Error).message })
      }
    }

    const confirmed = results.filter(r => r.success).length
    const skipped = results.filter(r => !r.success).length

    await audit(ctx, {
      action: 'payment.batch_confirm',
      entityType: 'payment',
      after: { threshold, confirmed, skipped, results: results.map(r => ({ paymentId: r.paymentId, studentName: r.studentName, score: r.score, success: r.success })) },
    })

    return NextResponse.json(serialize({ ok: true, confirmed, skipped, total: results.length, threshold, results }))
  } catch (e) {
    if (e instanceof ForbiddenError) return NextResponse.json({ error: 'forbidden', required: e.required, your: e.your }, { status: 403 })
    throw e
  }
}

/** Preview: count how many payments would be auto-confirmed at a given threshold. */
export async function GET(req: Request) {
  try {

  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const url = new URL(req.url)
  const threshold = Math.min(99, Math.max(80, Number(url.searchParams.get('threshold') || 95)))

  const unmatched = await db.payment.findMany({
    where: { organizationId: orgId, status: 'unmatched' },
    take: 200,
  })

  let eligible = 0
  const candidates: { paymentId: string; payerName: string | null; amount: number; studentName: string; score: number }[] = []

  for (const payment of unmatched) {
    const suggestions = await persistSuggestions(payment.id, orgId)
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
