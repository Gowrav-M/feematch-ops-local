import {getSession, requireSession, requireRole, audit, serialize, tenant, type Role, num } from '@/lib/session'
import { db } from '@/lib/db'
import { NextResponse } from 'next/server'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {

  const ctx = await requireSession()
  const orgId = tenant(ctx)

  const [students, feeInstances, payments, exceptions, imports, screenshots] = await Promise.all([
    db.student.count({ where: { organizationId: orgId } }),
    db.feeInstance.findMany({ where: { organizationId: orgId } }),
    db.payment.findMany({ where: { organizationId: orgId } }),
    db.exception.findMany({ where: { organizationId: orgId, status: { in: ['open', 'in_progress'] } } }),
    db.import.findMany({ where: { organizationId: orgId }, orderBy: { createdAt: 'desc' }, take: 5 }),
    db.screenshotDocument.count({ where: { organizationId: orgId } }),
  ])

  const totalDue = feeInstances.reduce((s, f) => s + (num(f.amount) - num(f.discount) - num(f.scholarship) - num(f.waiver)), 0)
  const confirmedCollected = feeInstances.reduce((s, f) => s + num(f.paidAmount), 0)
  const partialCount = feeInstances.filter(f => f.status === 'partial').length
  const overdueAmount = feeInstances.filter(f => f.status === 'overdue').reduce((s, f) => s + (num(f.amount) - num(f.paidAmount) - num(f.discount) - num(f.scholarship) - num(f.waiver)), 0)
  const unmatchedAmount = payments.filter(p => p.status === 'unmatched' || p.status === 'unresolved').reduce((s, p) => s + num(p.amount), 0)
  // Credit balance = sum of overpayments across fee instances (paidAmount
  // greater than the net charge). This is money received and matched to a
  // student but NOT yet allocated to a specific fee — held as credit.
  const creditBalance = feeInstances.reduce((s, f) => {
    const net = num(f.amount) - num(f.discount) - num(f.scholarship) - num(f.waiver)
    return s + Math.max(0, num(f.paidAmount) - net)
  }, 0)
  // Matched-but-unallocated = matched payments whose amount exceeds what
  // has been allocated to fee instances. This is the bridge between the
  // "matched payments" total and the "allocated to fees" total.
  const matchedPaymentTotal = payments.filter(p => p.status === 'matched' || p.status === 'split').reduce((s, p) => s + num(p.amount), 0)
  const matchedUnallocated = Math.max(0, matchedPaymentTotal - confirmedCollected)
  const unresolvedExceptions = exceptions.length
  const reconciliationPct = payments.length === 0 ? 0 : Math.round((payments.filter(p => p.status === 'matched').length / payments.length) * 100)
  const awaitingReview = payments.filter(p => p.status === 'unmatched').length

  // Chart: collection over last 6 months (by paidAt month)
  const now = new Date()
  const months: { label: string; collected: number; unmatched: number }[] = []
  for (let i = 5; i >= 0; i--) {
    const m = new Date(now.getFullYear(), now.getMonth() - i, 1)
    const next = new Date(now.getFullYear(), now.getMonth() - i + 1, 1)
    const inMonth = payments.filter(p => p.paidAt >= m && p.paidAt < next)
    months.push({
      label: m.toLocaleString('en-IN', { month: 'short' }),
      collected: inMonth.filter(p => p.status === 'matched').reduce((s, p) => s + num(p.amount), 0),
      unmatched: inMonth.filter(p => p.status !== 'matched').reduce((s, p) => s + num(p.amount), 0),
    })
  }

  // Chart: matched vs unresolved (pie)
  const matchedCount = payments.filter(p => p.status === 'matched').length
  const unresolvedCount = payments.filter(p => p.status === 'unresolved').length
  const unmatchedCount = payments.filter(p => p.status === 'unmatched').length

  // Chart: batch-wise collection
  const batches = await db.batch.findMany({ where: { organizationId: orgId } })
  const batchWise = await Promise.all(batches.map(async b => {
    const fis = feeInstances.filter(f => f.batchId === b.id)
    const collected = fis.reduce((s, f) => s + num(f.paidAmount), 0)
    const due = fis.reduce((s, f) => s + (num(f.amount) - num(f.discount) - num(f.scholarship) - num(f.waiver)), 0)
    return { name: b.name, collected, due, remaining: Math.max(0, due - collected) }
  }))

  // Recent corrections (audit log financial actions)
  const recentCorrections = await db.auditLog.findMany({
    where: { organizationId: orgId, action: { startsWith: 'payment.' } },
    orderBy: { createdAt: 'desc' },
    take: 6,
  })

  return NextResponse.json(serialize({
    kpis: {
      totalDue, confirmedCollected, partialCount, overdueAmount,
      unmatchedAmount, unresolvedExceptions, reconciliationPct, awaitingReview,
      studentCount: students, screenshotCount: screenshots,
      creditBalance, matchedUnallocated, matchedPaymentTotal,
    },
    charts: {
      collectionOverTime: months,
      matchedVsUnresolved: [
        { name: 'Matched', value: matchedCount },
        { name: 'Unmatched', value: unmatchedCount },
        { name: 'Unresolved', value: unresolvedCount },
      ],
      batchWise,
    },
    recentImports: imports,
    recentCorrections,
  }))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
