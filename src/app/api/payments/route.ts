import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import {requireSession, tenant, serialize, num } from '@/lib/session'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {

  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const url = new URL(req.url)
  const status = url.searchParams.get('status')
  const source = url.searchParams.get('source')
  const search = url.searchParams.get('search')
  const branchId = url.searchParams.get('branchId')
  const dateFrom = url.searchParams.get('dateFrom')
  const dateTo = url.searchParams.get('dateTo')
  const minAmount = url.searchParams.get('minAmount')
  const maxAmount = url.searchParams.get('maxAmount')

  const where: Record<string, unknown> = { organizationId: orgId }
  if (status && status !== 'all') where.status = status
  if (source && source !== 'all') where.type = source

  // Date range filter on paidAt
  if (dateFrom || dateTo) {
    const paidAt: Record<string, Date> = {}
    if (dateFrom) paidAt.gte = new Date(dateFrom)
    if (dateTo) {
      const end = new Date(dateTo)
      end.setHours(23, 59, 59, 999)
      paidAt.lte = end
    }
    where.paidAt = paidAt
  }

  // Amount range filter
  if (minAmount || maxAmount) {
    const amount: Record<string, number> = {}
    if (minAmount) amount.gte = Number(minAmount)
    if (maxAmount) amount.lte = Number(maxAmount)
    where.amount = amount
  }

  let payments = await db.payment.findMany({
    where,
    include: {
      source: true,
      matches: { where: { status: 'confirmed' }, include: { student: true, allocations: true } },
      exceptions: true,
      screenshots: true,
    },
    orderBy: { paidAt: 'desc' },
    take: 500,
  })

  // Branch filtering requires student join (via matches)
  if (branchId && branchId !== 'all') {
    payments = payments.filter(p => p.matches.some(m => m.student.branchId === branchId))
  }
  if (search) {
    const q = search.toLowerCase()
    payments = payments.filter(p =>
      (p.payerName?.toLowerCase().includes(q)) ||
      (p.utr?.toLowerCase().includes(q)) ||
      (p.reference?.toLowerCase().includes(q)) ||
      (p.matches.some(m => m.student.name.toLowerCase().includes(q) || m.student.studentCode.toLowerCase().includes(q)))
    )
  }

  return NextResponse.json(serialize(payments))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
