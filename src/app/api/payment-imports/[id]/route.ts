import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOrganisationContext, requirePermission } from '@/lib/org-context'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

/**
 * GET /api/payment-imports/[id] — view import status with row summary.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireOrganisationContext()
    requirePermission(ctx, 'payments.view')
    const { id } = await params

    const paymentImport = await db.paymentImport.findFirst({
      where: { id, organizationId: ctx.organizationId },
      include: {
        rows: {
          orderBy: { rowNumber: 'asc' },
          take: 100, // limit to first 100 rows for the status view
          select: {
            id: true, rowNumber: true, validationStatus: true,
            duplicateStatus: true, commitStatus: true,
            resultingPaymentId: true, normalizationWarnings: true,
          },
        },
        _count: { select: { rows: true, duplicates: true } },
      },
    })

    if (!paymentImport) {
      return NextResponse.json(
        { ok: false, error: { code: 'NOT_FOUND', message: 'Import not found' } },
        { status: 404 },
      )
    }

    return NextResponse.json({ ok: true, data: paymentImport })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
