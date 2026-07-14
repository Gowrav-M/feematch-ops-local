import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireSession, tenant, audit } from '@/lib/session'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {

  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const { id } = await params
  const { body } = await req.json() as { body: string }
  const ex = await db.exception.findFirst({ where: { id, organizationId: orgId } })
  if (!ex) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const comment = await db.exceptionComment.create({
    data: { organizationId: orgId, exceptionId: id, authorId: ctx.userId, authorName: ctx.userName, body },
  })
  await audit(ctx, { action: 'exception.comment', entityType: 'exception', entityId: id, after: { body } })
  return NextResponse.json(comment)
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
