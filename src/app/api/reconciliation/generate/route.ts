import { NextResponse } from 'next/server'
import { requireOrganisationContext, requirePermission } from '@/lib/org-context'
import { handleApiError } from '@/lib/api-handler'
import { generateCandidatesForCase } from '@/lib/matching/index'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const generateSchema = z.object({
  paymentId: z.string().min(1).max(100),
})

/**
 * POST /api/reconciliation/generate — generate candidates for a payment.
 * Creates/updates the ReconciliationCase, generates candidates with evidence.
 */
export async function POST(req: Request) {
  try {
    const ctx = await requireOrganisationContext()
    requirePermission(ctx, 'reconciliation.confirm')
    const body = await req.json()
    const parse = generateSchema.safeParse(body)
    if (!parse.success) {
      return NextResponse.json(
        { ok: false, error: { code: 'VALIDATION_FAILED', message: 'Invalid payload', fieldErrors: parse.error.flatten().fieldErrors as Record<string, string[]> } },
        { status: 400 },
      )
    }

    const result = await generateCandidatesForCase(parse.data.paymentId, ctx.organizationId)
    if (!result) {
      return NextResponse.json(
        { ok: false, error: { code: 'NOT_FOUND', message: 'Payment not found or not eligible for matching' } },
        { status: 404 },
      )
    }

    return NextResponse.json({ ok: true, data: result })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
