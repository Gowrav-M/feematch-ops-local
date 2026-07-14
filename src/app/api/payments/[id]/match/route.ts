import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import {requireSession, requireRole, tenant, audit, serialize, ForbiddenError, num } from '@/lib/session'

export const dynamic = 'force-dynamic'

/** Confirm a match: payment → student, optionally allocate to fee instance(s). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireSession()
    requireRole(ctx, 'accountant')
    const orgId = tenant(ctx)
    const { id } = await params
    const body = await req.json() as {
      studentId: string
      allocations?: { feeInstanceId: string; amount: number }[]
      note?: string
    }

    const payment = await db.payment.findFirst({ where: { id, organizationId: orgId } })
    if (!payment) return NextResponse.json({ error: 'payment not found' }, { status: 404 })
    const student = await db.student.findFirst({ where: { id: body.studentId, organizationId: orgId } })
    if (!student) return NextResponse.json({ error: 'student not found' }, { status: 404 })

    // Duplicate UTR check
    if (payment.utr) {
      const dup = await db.payment.findFirst({
        where: { organizationId: orgId, utr: payment.utr, status: 'matched', id: { not: payment.id } },
      })
      if (dup) {
        await db.exception.create({
          data: {
            organizationId: orgId, type: 'duplicate_utr', severity: 'critical',
            paymentId: payment.id, assignedTo: ctx.userId, status: 'open',
            suggestedAction: 'UTR already reconciled. Mark as duplicate.',
          },
        })
        return NextResponse.json({ error: 'duplicate UTR detected — exception raised' }, { status: 409 })
      }
    }

    const match = await db.paymentMatch.create({
      data: {
        organizationId: orgId, paymentId: payment.id, studentId: student.id,
        confirmedBy: ctx.userId, confirmedRole: ctx.role, confirmedAt: new Date(),
        status: 'confirmed', note: body.note || null,
      },
    })

    let allocations = body.allocations
    if (!allocations || allocations.length === 0) {
      const fi = await db.feeInstance.findFirst({
        where: { organizationId: orgId, studentId: student.id, status: { in: ['due', 'partial', 'overdue'] } },
        orderBy: { dueDate: 'asc' },
      })
      if (fi) allocations = [{ feeInstanceId: fi.id, amount: num(payment.amount) }]
    }

    if (allocations) {
      let allocated = 0
      for (const a of allocations) {
        if (num(a.amount) <= 0) continue
        await db.paymentAllocation.create({
          data: { organizationId: orgId, paymentId: payment.id, paymentMatchId: match.id, feeInstanceId: a.feeInstanceId, amount: num(a.amount) },
        })
        const fi = await db.feeInstance.findFirst({ where: { id: a.feeInstanceId, organizationId: orgId } })
        if (fi) {
          const newPaid = num(fi.paidAmount) + num(a.amount)
          const remaining = num(fi.amount) - num(fi.discount) - num(fi.scholarship) - num(fi.waiver) - newPaid
          await db.feeInstance.update({
            where: { id: fi.id },
            data: { paidAmount: newPaid, status: remaining <= 0 ? 'paid' : 'partial' },
          })
          allocated += num(a.amount)
        }
      }
      await db.payment.update({ where: { id: payment.id }, data: { status: allocated < num(payment.amount) ? 'split' : 'matched' } })
    } else {
      await db.payment.update({ where: { id: payment.id }, data: { status: 'matched' } })
    }

    await db.matchSuggestion.updateMany({ where: { paymentId: payment.id, studentId: student.id, organizationId: orgId }, data: { status: 'confirmed' } })
    await db.matchSuggestion.updateMany({ where: { paymentId: payment.id, organizationId: orgId, status: 'pending' }, data: { status: 'rejected' } })
    await db.exception.updateMany({ where: { paymentId: payment.id, organizationId: orgId, status: { in: ['open', 'in_progress'] } }, data: { status: 'resolved' } })

    await audit(ctx, {
      action: 'payment.match.confirm',
      entityType: 'payment',
      entityId: payment.id,
      after: { studentId: student.id, studentName: student.name, amount: num(payment.amount), allocations },
    })

    return NextResponse.json(serialize({ ok: true, matchId: match.id }))
  } catch (e) {
    if (e instanceof ForbiddenError) return NextResponse.json({ error: 'forbidden', required: e.required, your: e.your }, { status: 403 })
    throw e
  }
}
