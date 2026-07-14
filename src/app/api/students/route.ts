import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import {requireSession, requireRole, tenant, audit, serialize, num } from '@/lib/session'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {

  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const url = new URL(req.url)
  const search = url.searchParams.get('search')
  const batchId = url.searchParams.get('batchId')
  const active = url.searchParams.get('active')

  const where: Record<string, unknown> = { organizationId: orgId }
  if (batchId && batchId !== 'all') where.batchId = batchId
  if (active === 'true') where.active = true
  if (active === 'false') where.active = false
  if (search) {
    where.OR = [
      { name: { contains: search } },
      { studentCode: { contains: search } },
    ]
  }

  const students = await db.student.findMany({
    where,
    include: {
      batch: true, branch: true,
      contacts: true, aliases: true,
      feeInstances: true,
      consents: true,
    },
    orderBy: { studentCode: 'asc' },
    take: 500,
  })

  const result = students.map(s => {
    const openBalance = s.feeInstances
      .filter(f => f.status !== 'paid' && f.status !== 'waived' && f.status !== 'refunded')
      .reduce((sum, f) => sum + (num(f.amount) - num(f.paidAmount) - num(f.discount) - num(f.scholarship) - num(f.waiver)), 0)
    return { ...s, openBalance }
  })

  return NextResponse.json(serialize(result))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}

export async function POST(req: Request) {
  try {

  const ctx = await requireSession()
  requireRole(ctx, 'accountant')
  const orgId = tenant(ctx)
  const body = await req.json() as {
    studentCode: string
    name: string
    batchId?: string
    branchId?: string
    active?: boolean
    contacts?: { relation: string; name: string; phone: string; isPrimary?: boolean }[]
  }

  const existing = await db.student.findUnique({ where: { organizationId_studentCode: { organizationId: orgId, studentCode: body.studentCode } } })
  if (existing) return NextResponse.json({ error: 'student code already exists' }, { status: 409 })

  const student = await db.student.create({
    data: {
      organizationId: orgId,
      studentCode: body.studentCode,
      name: body.name,
      batchId: body.batchId || null,
      branchId: body.branchId || null,
      active: body.active ?? true,
      contacts: body.contacts?.length ? { create: body.contacts.map(c => ({ ...c, organizationId: orgId })) } : undefined,
    },
    include: { contacts: true, batch: true, branch: true },
  })

  await audit(ctx, { action: 'student.create', entityType: 'student', entityId: student.id, after: body })
  return NextResponse.json(serialize(student))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
