import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import {requireSession, requireRole, tenant, audit, serialize, ForbiddenError, num } from '@/lib/session'

export const dynamic = 'force-dynamic'

/**
 * Undo the most recent confirmed match on a payment.
 * Reverses the allocation (debits fee instance), deletes the match, resets payment to unmatched.
 * Only works if the match was confirmed within the last 5 minutes (safety window).
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireSession()
    requireRole(ctx, 'accountant')
    const orgId = tenant(ctx)
    const { id } = await params

    const payment = await db.payment.findFirst({
      where: { id, organizationId: orgId },
      include: {
        matches: {
          where: { status: 'confirmed' },
          include: { allocations: true },
          orderBy: { confirmedAt: 'desc' },
          take: 1,
        },
      },
    })
    if (!payment) return NextResponse.json({ error: 'payment not found' }, { status: 404 })

    const match = payment.matches[0]
    if (!match) return NextResponse.json({ error: 'no confirmed match to undo' }, { status: 400 })

    // Safety: only allow undo within 5 minutes of confirmation
    if (match.confirmedAt) {
      const ageMs = Date.now() - new Date(match.confirmedAt).getTime()
      if (ageMs > 5 * 60 * 1000) {
        return NextResponse.json({ error: 'undo window expired (5 minutes)' }, { status: 400 })
      }
    }

    // Reverse allocations
    for (const alloc of match.allocations) {
      const fi = await db.feeInstance.findFirst({ where: { id: alloc.feeInstanceId, organizationId: orgId } })
      if (fi) {
        const newPaid = Math.max(0, num(fi.paidAmount) - num(alloc.amount))
        const remaining = num(fi.amount) - num(fi.discount) - num(fi.scholarship) - num(fi.waiver) - newPaid
        await db.feeInstance.update({
          where: { id: fi.id },
          data: {
            paidAmount: newPaid,
            status: remaining <= 0 ? 'paid' : (newPaid > 0 ? 'partial' : (fi.status === 'overdue' ? 'overdue' : 'due')),
          },
        })
      }
      await db.paymentAllocation.delete({ where: { id: alloc.id } })
    }

    // Delete the match
    await db.paymentMatch.update({ where: { id: match.id }, data: { status: 'rejected' } })

    // Reset payment to unmatched
    await db.payment.update({ where: { id: payment.id }, data: { status: 'unmatched' } })

    // Reopen exceptions
    await db.exception.updateMany({
      where: { paymentId: payment.id, organizationId: orgId },
      data: { status: 'open' },
    })

    await audit(ctx, {
      action: 'payment.match.undo',
      entityType: 'payment',
      entityId: payment.id,
      before: { matchId: match.id, studentId: match.studentId },
      after: { status: 'unmatched' },
    })

    return NextResponse.json(serialize({ ok: true, undoneMatchId: match.id }))
  } catch (e) {
    if (e instanceof ForbiddenError) return NextResponse.json({ error: 'forbidden', required: e.required, your: e.your }, { status: 403 })
    throw e
  }
}
