import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOrganisationContext, requirePermission } from '@/lib/org-context'
import { handleApiError } from '@/lib/api-handler'
import { SOURCE_TYPES } from '@/lib/ingestion'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const createImportSchema = z.object({
  sourceType: z.enum(SOURCE_TYPES),
  paymentSourceId: z.string().min(1).max(100).optional(),
  commitMode: z.enum(['partial', 'all_or_nothing']).default('partial'),
})

/**
 * GET /api/payment-imports — list imports for the current organisation.
 */
export async function GET() {
  try {
    const ctx = await requireOrganisationContext()
    requirePermission(ctx, 'payments.view')
    const imports = await db.paymentImport.findMany({
      where: { organizationId: ctx.organizationId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true, sourceType: true, originalFileName: true, status: true,
        totalRows: true, validRows: true, invalidRows: true, duplicateRows: true,
        committedRows: true, createdAt: true, committedAt: true,
      },
    })
    return NextResponse.json({ ok: true, data: imports })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}

/**
 * POST /api/payment-imports — create a new import record (without file).
 * Used for manual entry (cash, bank transfer).
 */
export async function POST(req: Request) {
  try {
    const ctx = await requireOrganisationContext()
    requirePermission(ctx, 'payments.import')
    const body = await req.json()
    const parse = createImportSchema.safeParse(body)
    if (!parse.success) {
      return NextResponse.json(
        { ok: false, error: { code: 'VALIDATION_FAILED', message: 'Invalid import payload', fieldErrors: parse.error.flatten().fieldErrors as Record<string, string[]> } },
        { status: 400 },
      )
    }

    const paymentImport = await db.paymentImport.create({
      data: {
        organizationId: ctx.organizationId,
        sourceType: parse.data.sourceType,
        originalFileName: `manual-${parse.data.sourceType}-${Date.now()}`,
        safeStoredFileName: `manual-${Date.now()}`,
        storagePath: 'manual',
        mimeType: 'manual',
        sizeBytes: 0,
        uploadedBy: ctx.userId,
        paymentSourceId: parse.data.paymentSourceId ?? null,
        commitMode: parse.data.commitMode,
        createdBy: ctx.userId,
      },
    })

    return NextResponse.json({ ok: true, data: paymentImport }, { status: 201 })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
