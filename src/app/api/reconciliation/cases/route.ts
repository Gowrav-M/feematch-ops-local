import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOrganisationContext, requirePermission } from '@/lib/org-context'
import { handleApiError } from '@/lib/api-handler'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const listCasesSchema = z.object({
  status: z.string().optional(),
  assignedTo: z.string().optional(),
  limit: z.coerce.number().min(1).max(100).default(50),
})

/**
 * GET /api/reconciliation/cases — list reconciliation cases for the current org.
 */
export async function GET(req: Request) {
  try {
    const ctx = await requireOrganisationContext()
    requirePermission(ctx, 'reconciliation.view')
    const url = new URL(req.url)
    const parse = listCasesSchema.safeParse({
      status: url.searchParams.get('status') || undefined,
      assignedTo: url.searchParams.get('assignedTo') || undefined,
      limit: url.searchParams.get('limit') || 50,
    })
    if (!parse.success) {
      return NextResponse.json(
        { ok: false, error: { code: 'VALIDATION_FAILED', message: 'Invalid query', fieldErrors: parse.error.flatten().fieldErrors as Record<string, string[]> } },
        { status: 400 },
      )
    }

    const where: Record<string, unknown> = { organizationId: ctx.organizationId }
    if (parse.data.status) where.status = parse.data.status
    if (parse.data.assignedTo) where.assignedTo = parse.data.assignedTo

    const cases = await db.reconciliationCase.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: parse.data.limit,
      include: {
        payment: { select: { id: true, amount: true, payerName: true, payerPhone: true, utr: true, status: true, paidAt: true, type: true } },
        _count: { select: { candidates: true, decisions: true } },
      },
    })

    return NextResponse.json({ ok: true, data: cases })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
