import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireSession, tenant, serialize } from '@/lib/session'

export const dynamic = 'force-dynamic'

/**
 * Advanced analytics for the analytics dashboard.
 * Returns collection trends, batch performance, source breakdown,
 * reconciliation velocity, and aging analysis.
 */
export async function GET() {
  const ctx = await requireSession()
  const orgId = tenant(ctx)

  const [payments, feeInstances, batches, exceptions] = await Promise.all([
    db.payment.findMany({
      where: { organizationId: orgId },
      include: { source: true, matches: { where: { status: 'confirmed' }, include: { student: { include: { batch: true } } } } },
      orderBy: { paidAt: 'asc' },
    }),
    db.feeInstance.findMany({ where: { organizationId: orgId }, include: { student: { include: { batch: true } } } }),
    db.batch.findMany({ where: { organizationId: orgId } }),
    db.exception.findMany({ where: { organizationId: orgId } }),
  ])

  // 1. Collection trend — last 8 weeks
  const now = new Date()
  const weeks: { label: string; collected: number; unmatched: number; count: number }[] = []
  for (let i = 7; i >= 0; i--) {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i * 7)
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7)
    const inWeek = payments.filter(p => p.paidAt >= start && p.paidAt < end)
    weeks.push({
      label: `W${8 - i}`,
      collected: inWeek.filter(p => p.status === 'matched' || p.status === 'split').reduce((s, p) => s + p.amount, 0),
      unmatched: inWeek.filter(p => p.status !== 'matched' && p.status !== 'split').reduce((s, p) => s + p.amount, 0),
      count: inWeek.length,
    })
  }

  // 2. Batch performance comparison
  const batchPerf = batches.map(b => {
    const fis = feeInstances.filter(f => f.student?.batchId === b.id)
    const totalDue = fis.reduce((s, f) => s + (f.amount - f.discount - f.scholarship - f.waiver), 0)
    const collected = fis.reduce((s, f) => s + f.paidAmount, 0)
    const outstanding = totalDue - collected
    const collectionRate = totalDue > 0 ? Math.round((collected / totalDue) * 100) : 0
    const students = new Set(fis.map(f => f.studentId)).size
    const overdue = fis.filter(f => f.status === 'overdue').length
    return { name: b.name, code: b.code, totalDue, collected, outstanding, collectionRate, students, overdue }
  })

  // 3. Source breakdown
  const sourceMap: Record<string, { count: number; amount: number; matched: number }> = {}
  for (const p of payments) {
    const key = p.source?.label || p.type
    sourceMap[key] = sourceMap[key] || { count: 0, amount: 0, matched: 0 }
    sourceMap[key].count++
    sourceMap[key].amount += p.amount
    if (p.status === 'matched' || p.status === 'split') sourceMap[key].matched++
  }
  const sourceBreakdown = Object.entries(sourceMap).map(([source, v]) => ({
    source, count: v.count, amount: v.amount, matched: v.matched,
    matchRate: v.count > 0 ? Math.round((v.matched / v.count) * 100) : 0,
  })).sort((a, b) => b.amount - a.amount)

  // 4. Reconciliation velocity — avg time from payment to match (hours)
  const matchTimes: number[] = []
  for (const p of payments) {
    const m = p.matches[0]
    if (m?.confirmedAt) {
      matchTimes.push((m.confirmedAt.getTime() - p.receivedAt.getTime()) / 36e5)
    }
  }
  const avgMatchTime = matchTimes.length ? Math.round(matchTimes.reduce((a, b) => a + b, 0) / matchTimes.length) : 0
  const medianMatchTime = matchTimes.length ? Math.round(matchTimes.sort((a, b) => a - b)[Math.floor(matchTimes.length / 2)]) : 0

  // 5. Exception aging
  const nowMs = Date.now()
  const agingBuckets = { '0-24h': 0, '1-3d': 0, '3-7d': 0, '7d+': 0 }
  for (const e of exceptions) {
    if (e.status === 'resolved' || e.status === 'closed') continue
    const hours = (nowMs - new Date(e.createdAt).getTime()) / 36e5
    if (hours < 24) agingBuckets['0-24h']++
    else if (hours < 72) agingBuckets['1-3d']++
    else if (hours < 168) agingBuckets['3-7d']++
    else agingBuckets['7d+']++
  }

  // 6. Daily collection rate (last 14 days)
  const dailyRate: { date: string; rate: number; collected: number; total: number }[] = []
  for (let i = 13; i >= 0; i--) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)
    const next = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)
    const inDay = payments.filter(p => p.paidAt >= day && p.paidAt < next)
    const matched = inDay.filter(p => p.status === 'matched' || p.status === 'split').length
    dailyRate.push({
      date: day.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
      rate: inDay.length > 0 ? Math.round((matched / inDay.length) * 100) : 0,
      collected: matched,
      total: inDay.length,
    })
  }

  return NextResponse.json(serialize({
    weeks,
    batchPerf,
    sourceBreakdown,
    velocity: { avgMatchTime, medianMatchTime, totalMatched: matchTimes.length },
    aging: agingBuckets,
    dailyRate,
    summary: {
      totalPayments: payments.length,
      totalCollected: feeInstances.reduce((s, f) => s + f.paidAmount, 0),
      totalOutstanding: feeInstances.reduce((s, f) => s + Math.max(0, f.amount - f.paidAmount - f.discount - f.scholarship - f.waiver), 0),
      openExceptions: exceptions.filter(e => e.status !== 'resolved' && e.status !== 'closed').length,
    },
  }))
}
