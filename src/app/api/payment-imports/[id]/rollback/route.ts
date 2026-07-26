import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOrganisationContext, requirePermission } from '@/lib/org-context'
import { handleApiError } from '@/lib/api-handler'
import { rollbackImport, checkRollbackEligibility } from '@/lib/ingestion'

export const dynamic = 'force-dynamic'

/**
 * GET /api/payment-imports/[id]/rollback — check rollback eligibility.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireOrganisationContext()
    requirePermission(ctx, 'payments.import')
    const { id } = await params
    const eligibility = await checkRollbackEligibility(db, id, ctx.organizationId)
    return NextResponse.json({ ok: true, data: eligibility })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}

/**
 * POST /api/payment-imports/[id]/rollback — roll back an eligible import.
 *
 * Body: { reason: string }
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireOrganisationContext()
    requirePermission(ctx, 'payments.import')
    const { id } = await params
    const body = await req.json() as { reason: string }
    if (!body.reason) {
      return NextResponse.json(
        { ok: false, error: { code: 'VALIDATION_FAILED', message: 'reason is required' } },
        { status: 400 },
      )
    }
    const result = await rollbackImport(db, {
      importId: id,
      organizationId: ctx.organizationId,
      userId: ctx.userId,
      userName: ctx.userName,
      userRole: ctx.role,
      reason: body.reason,
    })
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: { code: 'VALIDATION_FAILED', message: result.error! } },
        { status: 422 },
      )
    }
    return NextResponse.json({ ok: true, data: result })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
