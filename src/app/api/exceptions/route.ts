import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireSession, tenant, serialize } from '@/lib/session'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {

  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const url = new URL(req.url)
  const status = url.searchParams.get('status')
  const type = url.searchParams.get('type')
  const severity = url.searchParams.get('severity')

  const where: Record<string, unknown> = { organizationId: orgId }
  if (status && status !== 'all') where.status = status
  if (type && type !== 'all') where.type = type
  if (severity && severity !== 'all') where.severity = severity

  const exceptions = await db.exception.findMany({
    where,
    include: {
      payment: { include: { matches: { where: { status: 'confirmed' }, include: { student: true } } } },
      screenshot: { include: { extracted: true } },
      feeInstance: { include: { student: true } },
      comments: { orderBy: { createdAt: 'asc' } },
    },
    orderBy: { createdAt: 'desc' },
    take: 200,
  })

  // Add age in hours
  const now = Date.now()
  const result = exceptions.map(e => ({
    ...e,
    ageHours: Math.round((now - new Date(e.createdAt).getTime()) / 36e5),
  }))

  return NextResponse.json(serialize(result))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
