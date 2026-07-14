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
  const action = url.searchParams.get('action')
  const entityType = url.searchParams.get('entityType')

  const where: Record<string, unknown> = { organizationId: orgId }
  if (action) where.action = { startsWith: action }
  if (entityType) where.entityType = entityType

  const logs = await db.auditLog.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 500,
  })
  return NextResponse.json(serialize(logs))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
