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
  const studentId = url.searchParams.get('studentId')
  const where: Record<string, unknown> = { organizationId: orgId }
  if (studentId) where.studentId = studentId
  const logs = await db.messageLog.findMany({
    where,
    include: { student: true, template: true, payment: true },
    orderBy: { createdAt: 'desc' },
    take: 100,
  })
  return NextResponse.json(serialize(logs))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
