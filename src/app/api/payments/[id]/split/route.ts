import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import {requireSession, requireRole, tenant, audit, serialize, ForbiddenError, num } from '@/lib/session'

export const dynamic = 'force-dynamic'

/** Split a payment across two or more fee instances. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
  const ctx = await requireSession()
  requireRole(ctx, 'accountant')
  const orgId = tenant(ctx)
  const { id } = await params
  const { studentId, allocations } = await req.json() as {
    studentId: string
    allocations: { feeInstanceId: string; amount: number }[]
  }

  const payment = await db.payment.findFirst({ where: { id, organizationId: orgId } })
  if (!payment) return NextResponse.json({ error: 'payment not found' }, { status: 404 })
  const student = await db.student.findFirst({ where: { id: studentId, organizationId: orgId } })
  if (!student) return NextResponse.json({ error: 'student not found' }, { status: 404 })

  const totalAlloc = allocations.reduce((s, a) => s + num(a.amount), 0)
  if (Math.abs(totalAlloc - num(payment.amount)) > 1) {
    return NextResponse.json({ error: `allocations (₹${totalAlloc}) must equal payment amount (₹${num(payment.amount)})` }, { status: 400 })
  }

  const match = await db.paymentMatch.create({
    data: {
      organizationId: orgId, paymentId: payment.id, studentId: student.id,
      confirmedBy: ctx.userId, confirmedRole: ctx.role, confirmedAt: new Date(),
      status: 'split',
    },
  })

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
    }
  }
  await db.payment.update({ where: { id: payment.id }, data: { status: 'split' } })

  await audit(ctx, {
    action: 'payment.split',
    entityType: 'payment',
    entityId: payment.id,
    after: { studentId: student.id, allocations },
  })

  return NextResponse.json(serialize({ ok: true, matchId: match.id }))
  } catch (e) {
    if (e instanceof ForbiddenError) return NextResponse.json({ error: 'forbidden', required: e.required, your: e.your }, { status: 403 })
    throw e
  }
}
