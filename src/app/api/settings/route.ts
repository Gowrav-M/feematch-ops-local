import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireSession, requireRole, tenant, audit, serialize } from '@/lib/session'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {

  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const [org, members, branches, sources, templates, subscription] = await Promise.all([
    db.organization.findUnique({ where: { id: orgId } }),
    db.organizationMember.findMany({ where: { organizationId: orgId }, include: { user: true } }),
    db.branch.findMany({ where: { organizationId: orgId } }),
    db.paymentSource.findMany({ where: { organizationId: orgId } }),
    db.messageTemplate.count({ where: { organizationId: orgId } }),
    db.subscription.findFirst({ where: { organizationId: orgId } }),
  ])
  return NextResponse.json(serialize({ org, members, branches, sources, templatesCount: templates, subscription }))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}

export async function PATCH(req: Request) {
  try {

  const ctx = await requireSession()
  requireRole(ctx, 'admin')
  const orgId = tenant(ctx)
  const body = await req.json() as Partial<{ name: string; city: string; contactPerson: string; retentionDays: number; currency: string }>
  const before = await db.organization.findUnique({ where: { id: orgId } })
  const org = await db.organization.update({ where: { id: orgId }, data: body })
  await audit(ctx, { action: 'settings.update', entityType: 'organization', entityId: orgId, before, after: body })
  return NextResponse.json(serialize(org))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
