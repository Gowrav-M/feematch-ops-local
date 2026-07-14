import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireSession, requireRole, tenant, audit, serialize } from '@/lib/session'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {

  const ctx = await requireSession()
  requireRole(ctx, 'accountant')
  const orgId = tenant(ctx)
  const { id } = await params
  const body = await req.json() as Partial<{
    status: string
    discount: number
    scholarship: number
    waiver: number
    lateFee: number
    refundAmount: number
  }>
  const before = await db.feeInstance.findFirst({ where: { id, organizationId: orgId } })
  if (!before) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const fi = await db.feeInstance.update({ where: { id }, data: body })
  await audit(ctx, { action: 'fee_instance.update', entityType: 'fee_instance', entityId: id, before, after: body })
  return NextResponse.json(serialize(fi))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
