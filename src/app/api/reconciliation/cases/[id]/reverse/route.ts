import { NextResponse } from 'next/server'
import { requireOrganisationContext, requirePermission } from '@/lib/org-context'
import { handleApiError } from '@/lib/api-handler'
import { toFinancialContext } from '@/lib/financial'
import { reverseDecision } from '@/lib/matching/index'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const reverseSchema = z.object({
  previousDecisionId: z.string().min(1).max(100),
  reason: z.string().min(1).max(500),
})

/**
 * POST /api/reconciliation/cases/[id]/reverse — reverse a decision.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireOrganisationContext()
    requirePermission(ctx, 'reconciliation.reverse')
    const fctx = toFinancialContext(ctx)
    const { id } = await params
    const body = await req.json()
    const parse = reverseSchema.safeParse(body)
    if (!parse.success) {
      return NextResponse.json(
        { ok: false, error: { code: 'VALIDATION_FAILED', message: 'Invalid payload', fieldErrors: parse.error.flatten().fieldErrors as Record<string, string[]> } },
        { status: 400 },
      )
    }

    const result = await reverseDecision(fctx, {
      caseId: id,
      previousDecisionId: parse.data.previousDecisionId,
      reason: parse.data.reason,
    })

    if (!result.ok) {
      const status = result.error?.code === 'ALREADY_REVERSED' ? 409 : 422
      return NextResponse.json(
        { ok: false, error: { code: result.error!.code, message: result.error!.message } },
        { status },
      )
    }

    return NextResponse.json({ ok: true, data: { decisionId: result.decisionId } })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
