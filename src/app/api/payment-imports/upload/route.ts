import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOrganisationContext, requirePermission } from '@/lib/org-context'
import { handleApiError } from '@/lib/api-handler'
import { verifyImportFile, getAdapterForFile, MAX_IMPORT_SIZE_BYTES } from '@/lib/ingestion'
import { writeFileSync, mkdirSync } from 'fs'
import { join } from 'path'

export const dynamic = 'force-dynamic'

const UPLOAD_DIR = process.env.UPLOAD_DIR || './data/uploads'

/**
 * POST /api/payment-imports/upload — upload a file and create an import record.
 *
 * Multipart form data:
 *   - file: the CSV or XLSX file
 *   - sourceType: csv|xlsx|bank_statement|gateway_export|upi_export
 *   - paymentSourceId?: optional payment source ID
 *   - commitMode?: partial|all_or_nothing (default: partial)
 *
 * Returns the created PaymentImport record with an initial parse of headers
 * and a suggested column mapping.
 */
export async function POST(req: Request) {
  try {
    const ctx = await requireOrganisationContext()
    requirePermission(ctx, 'payments.import')

    const formData = await req.formData()
    const file = formData.get('file') as File | null
    const sourceType = formData.get('sourceType') as string | null
    const paymentSourceId = formData.get('paymentSourceId') as string | null
    const commitMode = (formData.get('commitMode') as string | null) ?? 'partial'

    if (!file) {
      return NextResponse.json(
        { ok: false, error: { code: 'VALIDATION_FAILED', message: 'No file provided' } },
        { status: 400 },
      )
    }
    if (!sourceType) {
      return NextResponse.json(
        { ok: false, error: { code: 'VALIDATION_FAILED', message: 'sourceType is required' } },
        { status: 400 },
      )
    }

    // Read the file into a buffer
    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    // Verify file security
    const securityCheck = verifyImportFile({
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      buffer,
    })
    if (!securityCheck.ok) {
      return NextResponse.json(
        { ok: false, error: { code: 'VALIDATION_FAILED', message: securityCheck.error! } },
        { status: 400 },
      )
    }

    // Get the adapter for this file
    const adapter = getAdapterForFile({
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      buffer,
    })
    if (!adapter) {
      return NextResponse.json(
        { ok: false, error: { code: 'VALIDATION_FAILED', message: 'Could not detect file format' } },
        { status: 400 },
      )
    }

    // Parse the file to get headers
    const parsed = await adapter.parse({
      buffer,
      fileName: file.name,
      organizationId: ctx.organizationId,
    })

    // Suggest column mapping
    const suggestedMapping = adapter.suggestColumnMapping(parsed.headers)

    // Store the file safely
    mkdirSync(UPLOAD_DIR, { recursive: true })
    const storagePath = join(UPLOAD_DIR, securityCheck.safeFileName!)
    writeFileSync(storagePath, buffer)

    // Create the PaymentImport record
    const paymentImport = await db.paymentImport.create({
      data: {
        organizationId: ctx.organizationId,
        sourceType,
        originalFileName: file.name,
        safeStoredFileName: securityCheck.safeFileName!,
        storagePath,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: buffer.length,
        uploadedBy: ctx.userId,
        paymentSourceId: paymentSourceId ?? null,
        commitMode,
        createdBy: ctx.userId,
        status: 'uploaded',
        totalRows: parsed.totalRows,
        parsedAt: new Date(),
      },
    })

    return NextResponse.json({
      ok: true,
      data: {
        import: paymentImport,
        headers: parsed.headers,
        totalRows: parsed.totalRows,
        warnings: parsed.warnings,
        suggestedMapping,
      },
    }, { status: 201 })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
