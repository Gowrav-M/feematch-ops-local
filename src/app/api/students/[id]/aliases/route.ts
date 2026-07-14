import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireSession, requireRole, tenant, audit } from '@/lib/session'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {

  const ctx = await requireSession()
  requireRole(ctx, 'accountant')
  const orgId = tenant(ctx)
  const { id } = await params
  const { aliasName, aliasPhone, source } = await req.json() as { aliasName: string; aliasPhone?: string; source: string }
  const student = await db.student.findFirst({ where: { id, organizationId: orgId } })
  if (!student) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const alias = await db.payerAlias.create({
    data: { organizationId: orgId, studentId: id, aliasName, aliasPhone, source },
  })
  await audit(ctx, { action: 'student.alias.add', entityType: 'student', entityId: id, after: { aliasName, aliasPhone } })
  return NextResponse.json(alias)
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
