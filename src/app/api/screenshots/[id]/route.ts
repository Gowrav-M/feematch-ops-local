import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireSession, tenant, serialize } from '@/lib/session'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {

  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const { id } = await params
  const ss = await db.screenshotDocument.findFirst({
    where: { id, organizationId: orgId },
    include: { extracted: true, payment: { include: { matches: { include: { student: true } } } } },
  })
  if (!ss) return NextResponse.json({ error: 'not found' }, { status: 404 })
  return NextResponse.json(serialize(ss))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
