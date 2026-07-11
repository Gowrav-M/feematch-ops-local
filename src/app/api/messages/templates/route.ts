import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireSession, requireRole, tenant, serialize } from '@/lib/session'

export const dynamic = 'force-dynamic'

export async function GET() {
  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const templates = await db.messageTemplate.findMany({ where: { organizationId: orgId }, orderBy: { key: 'asc' } })
  return NextResponse.json(serialize(templates))
}

export async function POST(req: Request) {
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
}
