import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOrganisationContext, requirePermission } from '@/lib/org-context'
import { handleApiError } from '@/lib/api-handler'
import { generateErrorReport } from '@/lib/ingestion'

export const dynamic = 'force-dynamic'

/**
 * GET /api/payment-imports/[id]/error-report — download a CSV error report.
 *
 * Returns a CSV with formula-injection escaping.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireOrganisationContext()
    requirePermission(ctx, 'payments.view')
    const { id } = await params

    const issues = await db.importValidationIssue.findMany({
      where: { importId: id, organizationId: ctx.organizationId },
      include: { row: { select: { normalizedData: true } } },
      orderBy: { rowNumber: 'asc' },
    })

    const rows = issues.map(issue => {
      const normalized = issue.row.normalizedData ? JSON.parse(issue.row.normalizedData) : null
      return {
        rowNumber: issue.rowNumber,
        paymentReference: normalized?.utr ?? normalized?.externalReference ?? null,
        normalizedAmount: normalized?.amount ?? null,
        errorCode: issue.errorCode,
        errorMessage: issue.errorMessage,
        recommendedCorrection: issue.recommendedCorrection,
        severity: issue.severity,
      }
    })

    const csv = generateErrorReport(rows)
    return new NextResponse(csv, {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="import-${id}-errors.csv"`,
      },
    })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
