import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireSession, requireRole, tenant, audit, serialize } from '@/lib/session'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {

  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const { id } = await params
  const student = await db.student.findFirst({
    where: { id, organizationId: orgId },
    include: {
      batch: true, branch: true,
      contacts: true, aliases: true,
      feeInstances: { orderBy: { dueDate: 'desc' } },
      consents: true,
      matchSuggestions: { include: { payment: true }, orderBy: { createdAt: 'desc' }, take: 10 },
    },
  })
  if (!student) return NextResponse.json({ error: 'not found' }, { status: 404 })
  return NextResponse.json(serialize(student))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {

  const ctx = await requireSession()
  requireRole(ctx, 'accountant')
  const orgId = tenant(ctx)
  const { id } = await params
  const body = await req.json() as Partial<{ name: string; batchId: string; branchId: string; active: boolean }>
  const before = await db.student.findFirst({ where: { id, organizationId: orgId } })
  if (!before) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const student = await db.student.update({ where: { id }, data: body })
  await audit(ctx, { action: 'student.update', entityType: 'student', entityId: id, before, after: body })
  return NextResponse.json(serialize(student))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
