import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOrganisationContext, requirePermission } from '@/lib/org-context'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

/**
 * GET /api/reconciliation/cases/[id] — get case detail with candidates + evidence.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireOrganisationContext()
    requirePermission(ctx, 'reconciliation.view')
    const { id } = await params

    const reconciliationCase = await db.reconciliationCase.findFirst({
      where: { id, organizationId: ctx.organizationId },
      include: {
        payment: {
          include: {
            source: true,
            screenshots: { include: { extracted: true } },
            bankTransactions: true,
          },
        },
        candidates: {
          where: { invalidatedAt: null },
          orderBy: { rank: 'asc' },
          include: {
            student: { include: { batch: true, branch: true, contacts: true } },
            evidence: { orderBy: { weight: 'desc' } },
          },
        },
        decisions: { orderBy: { createdAt: 'desc' }, take: 10 },
      },
    })

    if (!reconciliationCase) {
      return NextResponse.json(
        { ok: false, error: { code: 'NOT_FOUND', message: 'Reconciliation case not found' } },
        { status: 404 },
      )
    }

    return NextResponse.json({ ok: true, data: reconciliationCase })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
