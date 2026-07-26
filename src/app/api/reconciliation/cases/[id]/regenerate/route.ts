import { NextResponse } from 'next/server'
import { requireOrganisationContext, requirePermission } from '@/lib/org-context'
import { handleApiError } from '@/lib/api-handler'
import { regenerateCandidatesForCase } from '@/lib/matching/index'

export const dynamic = 'force-dynamic'

/**
 * POST /api/reconciliation/cases/[id]/regenerate — regenerate candidates.
 * Invalidates old candidates and generates new ones.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireOrganisationContext()
    requirePermission(ctx, 'reconciliation.confirm')
    const { id } = await params

    const result = await regenerateCandidatesForCase(id, ctx.organizationId)
    if (!result) {
      return NextResponse.json(
        { ok: false, error: { code: 'NOT_FOUND', message: 'Reconciliation case not found' } },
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
