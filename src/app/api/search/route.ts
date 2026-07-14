import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import {requireSession, tenant, serialize, num } from '@/lib/session'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

/**
 * Global search across payments, students, and fee instances.
 * Returns top matches grouped by type. Used by the command palette.
 */
export async function GET(req: Request) {
  try {

  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const url = new URL(req.url)
  const q = url.searchParams.get('q')?.trim().toLowerCase()
  if (!q || q.length < 2) return NextResponse.json({ payments: [], students: [], feeInstances: [] })

  const [payments, students, feeInstances] = await Promise.all([
    db.payment.findMany({
      where: {
        organizationId: orgId,
        OR: [
          { payerName: { contains: q } },
          { utr: { contains: q } },
          { reference: { contains: q } },
          { payerPhone: { contains: q } },
        ],
      },
      include: { source: true, matches: { where: { status: 'confirmed' }, include: { student: true } } },
      take: 5,
      orderBy: { paidAt: 'desc' },
    }),
    db.student.findMany({
      where: {
        organizationId: orgId,
        OR: [
          { name: { contains: q } },
          { studentCode: { contains: q } },
        ],
      },
      include: { batch: true, branch: true },
      take: 5,
    }),
    db.feeInstance.findMany({
      where: {
        organizationId: orgId,
        OR: [
          { description: { contains: q } },
          { student: { name: { contains: q } } },
          { student: { studentCode: { contains: q } } },
        ],
      },
      include: { student: true },
      take: 5,
      orderBy: { dueDate: 'desc' },
    }),
  ])

  return NextResponse.json(serialize({
    payments: payments.map(p => ({
      id: p.id, type: 'payment', label: p.payerName || 'Unknown payer',
      sublabel: `${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(num(p.amount))} · ${p.utr || p.reference || p.status}`,
      status: p.status, paidAt: p.paidAt, studentName: p.matches[0]?.student.name,
    })),
    students: students.map(s => ({
      id: s.id, type: 'student', label: s.name, sublabel: `${s.studentCode} · ${s.batch?.name || 'no batch'}`,
      active: s.active,
    })),
    feeInstances: feeInstances.map(f => ({
      id: f.id, type: 'fee', label: f.description, sublabel: `${f.student?.name || ''} · ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(num(f.amount))} · ${f.status}`,
      status: f.status, dueDate: f.dueDate,
    })),
  }))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
