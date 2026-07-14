import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireSession, requireRole, tenant, serialize } from '@/lib/session'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {

  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const templates = await db.messageTemplate.findMany({ where: { organizationId: orgId }, orderBy: { key: 'asc' } })
  return NextResponse.json(serialize(templates))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}

export async function POST(req: Request) {
  try {

  const ctx = await requireSession()
  requireRole(ctx, 'admin')
  const orgId = tenant(ctx)
  const body = await req.json() as { key: string; name: string; body: string; category?: string }
  const t = await db.messageTemplate.upsert({
    where: { organizationId_key: { organizationId: orgId, key: body.key } },
    update: { name: body.name, body: body.body, category: body.category || 'transactional' },
    create: { organizationId: orgId, ...body, category: body.category || 'transactional', approved: true },
  })
  return NextResponse.json(serialize(t))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
