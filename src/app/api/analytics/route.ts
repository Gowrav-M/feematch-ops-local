import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import {requireSession, tenant, serialize, num } from '@/lib/session'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

/**
 * Advanced analytics for the analytics dashboard.
 * Returns collection trends, batch performance, source breakdown,
 * reconciliation velocity, and aging analysis.
 * Supports ?range=7d|30d|90d|all (default 30d) for trend windows.
 */
export async function GET(req: Request) {
  try {

  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const url = new URL(req.url)
  const range = url.searchParams.get('range') || '30d'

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

  const now = new Date()

  // Determine trend periods based on range
  let periods: { label: string; start: Date; end: Date }[] = []
  if (range === '7d') {
    // 7 daily buckets
    for (let i = 6; i >= 0; i--) {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1)
      periods.push({ label: start.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }), start, end })
    }
  } else if (range === '30d') {
    // 30 daily buckets (compact labels)
    for (let i = 29; i >= 0; i--) {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1)
      periods.push({ label: i % 5 === 0 ? start.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '', start, end })
    }
  } else if (range === '90d') {
    // 12 weekly buckets
    for (let i = 11; i >= 0; i--) {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i * 7)
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7)
      periods.push({ label: `W${12 - i}`, start, end })
    }
  } else {
    // all — monthly buckets for last 12 months
    for (let i = 11; i >= 0; i--) {
      const start = new Date(now.getFullYear(), now.getMonth() - i, 1)
      const end = new Date(now.getFullYear(), now.getMonth() - i + 1, 1)
      periods.push({ label: start.toLocaleDateString('en-IN', { month: 'short' }), start, end })
    }
  }

  // 1. Collection trend
  const weeks = periods.map(p => {
    const inPeriod = payments.filter(pp => pp.paidAt >= p.start && pp.paidAt < p.end)
    return {
      label: p.label,
      collected: inPeriod.filter(pp => pp.status === 'matched' || pp.status === 'split').reduce((s, pp) => s + num(pp.amount), 0),
      unmatched: inPeriod.filter(pp => pp.status !== 'matched' && pp.status !== 'split').reduce((s, pp) => s + num(pp.amount), 0),
      count: inPeriod.length,
    }
  })

  // 2. Batch performance comparison
  const batchPerf = batches.map(b => {
    const fis = feeInstances.filter(f => f.student?.batchId === b.id)
    const totalDue = fis.reduce((s, f) => s + (num(f.amount) - num(f.discount) - num(f.scholarship) - num(f.waiver)), 0)
    const collected = fis.reduce((s, f) => s + num(f.paidAmount), 0)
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
    sourceMap[key].amount += num(p.amount)
    if (p.status === 'matched' || p.status === 'split') sourceMap[key].matched++
  }
  const sourceBreakdown = Object.entries(sourceMap).map(([source, v]) => ({
    source, count: v.count, amount: num(v.amount), matched: v.matched,
    matchRate: v.count > 0 ? Math.round((v.matched / v.count) * 100) : 0,
  })).sort((a, b) => num(b.amount) - num(a.amount))

  // 4. Reconciliation velocity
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

  // 6. Daily collection rate (last 14 days — always 14d regardless of range)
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

  const summary = {
    totalPayments: payments.length,
    totalCollected: feeInstances.reduce((s, f) => s + num(f.paidAmount), 0),
    totalOutstanding: feeInstances.reduce((s, f) => s + Math.max(0, num(f.amount) - num(f.paidAmount) - num(f.discount) - num(f.scholarship) - num(f.waiver)), 0),
    openExceptions: exceptions.filter(e => e.status !== 'resolved' && e.status !== 'closed').length,
  }
  const velocity = { avgMatchTime, medianMatchTime, totalMatched: matchTimes.length }

  // CSV export
  const format = url.searchParams.get('format')
  if (format === 'csv') {
    const inr0 = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n)
    const sections: string[] = []
    // Summary
    sections.push('# Analytics Summary')
    sections.push('Metric,Value')
    sections.push(`Total Payments,${summary.totalPayments}`)
    sections.push(`Total Collected,${inr0(summary.totalCollected)}`)
    sections.push(`Total Outstanding,${inr0(summary.totalOutstanding)}`)
    sections.push(`Open Exceptions,${summary.openExceptions}`)
    sections.push(`Avg Match Time (hours),${velocity.avgMatchTime}`)
    sections.push(`Median Match Time (hours),${velocity.medianMatchTime}`)
    sections.push('')
    // Collection trend
    sections.push('# Collection Trend')
    sections.push('Period,Collected,Unmatched,Count')
    for (const w of weeks) sections.push(`${w.label || 'N/A'},${w.collected},${w.unmatched},${w.count}`)
    sections.push('')
    // Batch performance
    sections.push('# Batch Performance')
    sections.push('Batch,Code,Students,Total Due,Collected,Outstanding,Collection Rate,Overdue')
    for (const b of batchPerf) sections.push(`"${b.name}",${b.code},${b.students},${b.totalDue},${b.collected},${b.outstanding},${b.collectionRate}%,${b.overdue}`)
    sections.push('')
    // Source breakdown
    sections.push('# Payment Source Breakdown')
    sections.push('Source,Count,Amount,Matched,Match Rate')
    for (const s of sourceBreakdown) sections.push(`"${s.source}",${s.count},${num(s.amount)},${s.matched},${s.matchRate}%`)
    sections.push('')
    // Exception aging
    sections.push('# Exception Aging')
    sections.push('Bucket,Count')
    for (const [k, v] of Object.entries(agingBuckets)) sections.push(`${k},${v}`)
    const csv = sections.join('\n')
    return new Response(csv, { headers: { 'content-type': 'text/csv', 'content-disposition': `attachment; filename="analytics-${range}-${new Date().toISOString().slice(0, 10)}.csv"` } })
  }

  return NextResponse.json(serialize({ range, weeks, batchPerf, sourceBreakdown, velocity, aging: agingBuckets, dailyRate, summary }))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
