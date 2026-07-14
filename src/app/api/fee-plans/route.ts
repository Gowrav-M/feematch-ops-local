import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireSession, tenant, serialize } from '@/lib/session'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {

  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const plans = await db.feePlan.findMany({ where: { organizationId: orgId }, orderBy: { createdAt: 'asc' } })
  return NextResponse.json(serialize(plans))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}

export async function POST(req: Request) {
  try {

  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const body = await req.json() as { name: string; frequency: string; amount: number }
  const plan = await db.feePlan.create({ data: { organizationId: orgId, ...body } })
  return NextResponse.json(serialize(plan))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
