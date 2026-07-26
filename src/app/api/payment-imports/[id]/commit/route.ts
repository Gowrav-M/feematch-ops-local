import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOrganisationContext, requirePermission } from '@/lib/org-context'
import { handleApiError } from '@/lib/api-handler'
import { commitImport } from '@/lib/ingestion'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const commitSchema = z.object({
  rowIds: z.array(z.string()).optional(),
  overrideDuplicateRowIds: z.array(z.string()).optional(),
  mode: z.enum(['partial', 'all_or_nothing']).optional(),
})

/**
 * POST /api/payment-imports/[id]/commit — commit selected rows via the
 * Checkpoint 3 financial service layer.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireOrganisationContext()
    requirePermission(ctx, 'payments.import')
    const { id } = await params
    const body = await req.json()
    const parse = commitSchema.safeParse(body)
    if (!parse.success) {
      return NextResponse.json(
        { ok: false, error: { code: 'VALIDATION_FAILED', message: 'Invalid commit payload', fieldErrors: parse.error.flatten().fieldErrors as Record<string, string[]> } },
        { status: 400 },
      )
    }

    const result = await commitImport(db, {
      importId: id,
      organizationId: ctx.organizationId,
      userId: ctx.userId,
      userName: ctx.userName,
      userRole: ctx.role,
      rowIds: parse.data.rowIds,
      overrideDuplicateRowIds: parse.data.overrideDuplicateRowIds,
      mode: parse.data.mode,
    })

    return NextResponse.json({ ok: result.ok, data: result })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
