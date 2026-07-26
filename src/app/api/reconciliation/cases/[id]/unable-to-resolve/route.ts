import { NextResponse } from 'next/server'
import { requireOrganisationContext, requirePermission } from '@/lib/org-context'
import { handleApiError } from '@/lib/api-handler'
import { toFinancialContext } from '@/lib/financial'
import { markUnableToResolve } from '@/lib/matching/index'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const unableSchema = z.object({
  reason: z.string().min(1).max(500),
})

/**
 * POST /api/reconciliation/cases/[id]/unable-to-resolve — mark case as unable to resolve.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireOrganisationContext()
    requirePermission(ctx, 'reconciliation.confirm')
    const fctx = toFinancialContext(ctx)
    const { id } = await params
    const body = await req.json()
    const parse = unableSchema.safeParse(body)
    if (!parse.success) {
      return NextResponse.json(
        { ok: false, error: { code: 'VALIDATION_FAILED', message: 'Invalid payload', fieldErrors: parse.error.flatten().fieldErrors as Record<string, string[]> } },
        { status: 400 },
      )
    }

    const result = await markUnableToResolve(fctx, {
      caseId: id,
      reason: parse.data.reason,
    })

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: { code: result.error!.code, message: result.error!.message } },
        { status: 422 },
      )
    }

    return NextResponse.json({ ok: true, data: { decisionId: result.decisionId } })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
