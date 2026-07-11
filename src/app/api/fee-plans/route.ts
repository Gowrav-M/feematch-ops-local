import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireSession, tenant, serialize } from '@/lib/session'

export const dynamic = 'force-dynamic'

export async function GET() {
  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const plans = await db.feePlan.findMany({ where: { organizationId: orgId }, orderBy: { createdAt: 'asc' } })
  return NextResponse.json(serialize(plans))
}

export async function POST(req: Request) {
  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const body = await req.json() as { name: string; frequency: string; amount: number }
  const plan = await db.feePlan.create({ data: { organizationId: orgId, ...body } })
  return NextResponse.json(serialize(plan))
}
