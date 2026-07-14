import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import {requireSession, tenant, serialize, num } from '@/lib/session'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

export async function GET(req: Request, { params }: { params: Promise<{ type: string }> }) {
  try {

  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const { type } = await params
  const url = new URL(req.url)
  const format = url.searchParams.get('format') || 'json'

  const [payments, feeInstances, exceptions, students, branches, batches, auditLogs, messageLogs, imports] = await Promise.all([
    db.payment.findMany({ where: { organizationId: orgId }, include: { matches: { where: { status: 'confirmed' }, include: { student: true } }, source: true } }),
    db.feeInstance.findMany({ where: { organizationId: orgId }, include: { student: true, batch: true } }),
    db.exception.findMany({ where: { organizationId: orgId }, include: { payment: true } }),
    db.student.findMany({ where: { organizationId: orgId }, include: { batch: true, branch: true } }),
    db.branch.findMany({ where: { organizationId: orgId } }),
    db.batch.findMany({ where: { organizationId: orgId } }),
    db.auditLog.findMany({ where: { organizationId: orgId } }),
    db.messageLog.findMany({ where: { organizationId: orgId }, include: { student: true } }),
    db.import.findMany({ where: { organizationId: orgId } }),
  ])

  let rows: Record<string, unknown>[] = []
  let title = type

  switch (type) {
    case 'collection-summary': {
      const collected = feeInstances.reduce((s, f) => s + num(f.paidAmount), 0)
      const due = feeInstances.reduce((s, f) => s + (num(f.amount) - num(f.discount) - num(f.scholarship) - num(f.waiver)), 0)
      rows = [{ metric: 'Total Collected', value: collected }, { metric: 'Total Due', value: due }, { metric: 'Outstanding', value: due - collected }, { metric: 'Students', value: students.length }, { metric: 'Payments Count', value: payments.length }]
      break
    }
    case 'unmatched-payments': {
      rows = payments.filter(p => p.status !== 'matched').map(p => ({ id: p.id, paidAt: p.paidAt, amount: num(p.amount), payerName: p.payerName, utr: p.utr, status: p.status }))
      break
    }
    case 'exception-aging': {
      const now = Date.now()
      rows = exceptions.map(e => ({ id: e.id, type: e.type, severity: e.severity, ageHours: Math.round((now - new Date(e.createdAt).getTime()) / 36e5), status: e.status, suggestedAction: e.suggestedAction }))
      break
    }
    case 'batch-wise-dues': {
      for (const b of batches) {
        const fis = feeInstances.filter(f => f.batchId === b.id)
        rows.push({ batch: b.name, students: fis.length, totalDue: fis.reduce((s, f) => s + (num(f.amount) - num(f.discount) - num(f.scholarship) - num(f.waiver)), 0), collected: fis.reduce((s, f) => s + num(f.paidAmount), 0) })
      }
      break
    }
    case 'staff-resolution': {
      const byStaff: Record<string, { resolved: number; total: number }> = {}
      for (const e of exceptions) {
        const k = e.assignedTo || 'unassigned'
        byStaff[k] = byStaff[k] || { resolved: 0, total: 0 }
        byStaff[k].total++
        if (e.status === 'resolved' || e.status === 'closed') byStaff[k].resolved++
      }
      rows = Object.entries(byStaff).map(([staff, v]) => ({ staff, resolved: v.resolved, total: v.total, rate: v.total ? Math.round((v.resolved / v.total) * 100) : 0 }))
      break
    }
    case 'payment-source-breakdown': {
      const bySrc: Record<string, { count: number; amount: number }> = {}
      for (const p of payments) {
        const k = p.source?.label || p.type
        bySrc[k] = bySrc[k] || { count: 0, amount: 0 }
        bySrc[k].count++
        bySrc[k].amount += num(p.amount)
      }
      rows = Object.entries(bySrc).map(([source, v]) => ({ source, count: v.count, amount: num(v.amount) }))
      break
    }
    case 'avg-reconciliation-time': {
      const times: number[] = []
      for (const p of payments) {
        const m = p.matches.find(x => x.confirmedAt)
        if (m?.confirmedAt) times.push((m.confirmedAt.getTime() - p.receivedAt.getTime()) / 36e5)
      }
      const avg = times.length ? times.reduce((a, b) => a + b, 0) / times.length : 0
      rows = [{ metric: 'Average reconciliation time (hours)', value: Math.round(avg) }, { metric: 'Payments reconciled', value: times.length }]
      break
    }
    case 'duplicate-payments': {
      const byUtr: Record<string, typeof payments> = {}
      for (const p of payments) { if (p.utr) { (byUtr[p.utr] = byUtr[p.utr] || []).push(p) } }
      rows = Object.entries(byUtr).filter(([, ps]) => ps.length > 1).flatMap(([utr, ps]) => ps.map(p => ({ utr, id: p.id, amount: num(p.amount), paidAt: p.paidAt, status: p.status })))
      break
    }
    default:
      rows = []
  }

  if (format === 'csv') {
    const headers = rows.length ? Object.keys(rows[0]) : []
    const csv = [headers.join(','), ...rows.map(r => headers.map(h => JSON.stringify(r[h] ?? '')).join(','))].join('\n')
    return new Response(csv, { headers: { 'content-type': 'text/csv', 'content-disposition': `attachment; filename="${type}.csv"` } })
  }

  return NextResponse.json(serialize({ title, rows, counts: { payments: payments.length, feeInstances: feeInstances.length, exceptions: exceptions.length, students: students.length, branches: branches.length, auditLogs: auditLogs.length, messageLogs: messageLogs.length, imports: imports.length } }))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
