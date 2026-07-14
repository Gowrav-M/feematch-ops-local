import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireSession, requireRole, tenant, audit, serialize } from '@/lib/session'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {

  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const { id } = await params
  const body = await req.json() as { status?: string; assignedTo?: string; suggestedAction?: string }
  const before = await db.exception.findFirst({ where: { id, organizationId: orgId } })
  if (!before) return NextResponse.json({ error: 'not found' }, { status: 404 })
  if (body.status === 'resolved' || body.status === 'closed') requireRole(ctx, 'reviewer')
  const updated = await db.exception.update({ where: { id }, data: body })
  await audit(ctx, { action: 'exception.update', entityType: 'exception', entityId: id, before, after: body })
  return NextResponse.json(serialize(updated))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
