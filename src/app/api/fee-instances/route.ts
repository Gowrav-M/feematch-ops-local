import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireSession, requireRole, tenant, serialize } from '@/lib/session'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const url = new URL(req.url)
  const status = url.searchParams.get('status')
  const studentId = url.searchParams.get('studentId')
  const where: Record<string, unknown> = { organizationId: orgId }
  if (status && status !== 'all') where.status = status
  if (studentId) where.studentId = studentId
  const instances = await db.feeInstance.findMany({
    where,
    include: { student: true, feePlan: true, allocations: true, batch: true },
    orderBy: { dueDate: 'desc' },
    take: 500,
  })
  return NextResponse.json(serialize(instances))
}

export async function POST(req: Request) {
  const ctx = await requireSession()
  requireRole(ctx, 'accountant')
  const orgId = tenant(ctx)
  const body = await req.json() as {
    studentId: string
    description: string
    amount: number
    dueDate: string
    feePlanId?: string
    batchId?: string
    branchId?: string
  }
  const fi = await db.feeInstance.create({
    data: {
      organizationId: orgId,
      studentId: body.studentId,
      feePlanId: body.feePlanId || null,
      batchId: body.batchId || null,
      branchId: body.branchId || null,
      description: body.description,
      amount: body.amount,
      dueDate: new Date(body.dueDate),
      status: 'due',
    },
  })
  return NextResponse.json(serialize(fi))
}
