import { NextResponse } from 'next/server'
import { requireOrganisationContext, requirePermission } from '@/lib/org-context'
import { handleApiError } from '@/lib/api-handler'
import { toFinancialContext } from '@/lib/financial'
import { confirmCandidate } from '@/lib/matching/index'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const confirmSchema = z.object({
  candidateId: z.string().min(1).max(100),
  reason: z.string().max(500).optional(),
})

/**
 * POST /api/reconciliation/cases/[id]/confirm — confirm a candidate.
 * Calls Checkpoint 3 confirmPaymentMatch (does NOT allocate).
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireOrganisationContext()
    requirePermission(ctx, 'reconciliation.confirm')
    const fctx = toFinancialContext(ctx)
    const { id } = await params
    const body = await req.json()
    const parse = confirmSchema.safeParse(body)
    if (!parse.success) {
      return NextResponse.json(
        { ok: false, error: { code: 'VALIDATION_FAILED', message: 'Invalid payload', fieldErrors: parse.error.flatten().fieldErrors as Record<string, string[]> } },
        { status: 400 },
      )
    }

    const result = await confirmCandidate(fctx, {
      caseId: id,
      candidateId: parse.data.candidateId,
      reason: parse.data.reason,
    })

    if (!result.ok) {
      const status = result.error?.code === 'CASE_ALREADY_RESOLVED' || result.error?.code === 'CONCURRENT_CONFLICT' ? 409 : 422
      return NextResponse.json(
        { ok: false, error: { code: result.error!.code, message: result.error!.message } },
        { status },
      )
    }

    return NextResponse.json({ ok: true, data: { decisionId: result.decisionId, paymentMatchId: result.paymentMatchId } })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
