import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireSession, tenant, serialize } from '@/lib/session'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const url = new URL(req.url)
  const status = url.searchParams.get('status')
  const source = url.searchParams.get('source')
  const search = url.searchParams.get('search')
  const branchId = url.searchParams.get('branchId')

  const where: Record<string, unknown> = { organizationId: orgId }
  if (status && status !== 'all') where.status = status
  if (source && source !== 'all') where.type = source

  let payments = await db.payment.findMany({
    where,
    include: {
      source: true,
      matches: { where: { status: 'confirmed' }, include: { student: true } },
      exceptions: true,
      screenshots: true,
    },
    orderBy: { paidAt: 'desc' },
    take: 200,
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
}
