import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOrganisationContext, requirePermission } from '@/lib/org-context'
import { handleApiError } from '@/lib/api-handler'
import { readFileSync } from 'fs'
import { getAdapterForFile, verifyImportFile } from '@/lib/ingestion'
import { Decimal } from '@prisma/client/runtime/library'
import { classifyDuplicate } from '@/lib/ingestion'

export const dynamic = 'force-dynamic'

/**
 * POST /api/payment-imports/[id]/preview — parse, normalize, validate, and
 * detect duplicates for all rows. Does NOT create any Payment records.
 *
 * Body:
 *   { mapping: { sourceColumn: canonicalField } }
 *
 * Returns:
 *   - import record with updated counters
 *   - rows with validation status, duplicate status, normalization warnings
 *   - validation issues for the error report
 *   - duplicate candidates
 *   - totals (total amount, valid amount, invalid amount, duplicate amount)
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireOrganisationContext()
    requirePermission(ctx, 'payments.import')
    const { id } = await params
    const body = await req.json() as { mapping: Record<string, import('@/lib/ingestion').CanonicalField> }

    const paymentImport = await db.paymentImport.findFirst({
      where: { id, organizationId: ctx.organizationId },
    })
    if (!paymentImport) {
      return NextResponse.json(
        { ok: false, error: { code: 'NOT_FOUND', message: 'Import not found' } },
        { status: 404 },
      )
    }

    // Read the stored file
    const buffer = Buffer.from(readFileSync(paymentImport.storagePath))

    // Re-verify security
    const securityCheck = verifyImportFile({
      fileName: paymentImport.originalFileName,
      mimeType: paymentImport.mimeType,
      buffer,
    })
    if (!securityCheck.ok) {
      return NextResponse.json(
        { ok: false, error: { code: 'VALIDATION_FAILED', message: securityCheck.error! } },
        { status: 400 },
      )
    }

    // Get the adapter
    const adapter = getAdapterForFile({
      fileName: paymentImport.originalFileName,
      mimeType: paymentImport.mimeType,
      buffer,
    })
    if (!adapter) {
      return NextResponse.json(
        { ok: false, error: { code: 'VALIDATION_FAILED', message: 'Could not detect file format' } },
        { status: 400 },
      )
    }

    // Parse the file
    const parsed = await adapter.parse({
      buffer,
      fileName: paymentImport.originalFileName,
      organizationId: ctx.organizationId,
    })

    // Fetch existing payments for duplicate detection
    const existingPayments = await db.payment.findMany({
      where: { organizationId: ctx.organizationId },
      select: { id: true, utr: true, reference: true, amount: true, paidAt: true, payerName: true },
    })

    // Normalize + validate + detect duplicates for each row
    const rowResults: Array<{
      rowNumber: number
      validationStatus: string
      duplicateStatus: string
      normalizationWarnings: string[]
      issues: Array<{ code: string; message: string; fieldName: string | null; severity: string }>
      normalizedData: Record<string, unknown> | null
    }> = []

    let validCount = 0
    let invalidCount = 0
    let duplicateCount = 0
    let totalAmount = new Decimal(0)
    let validAmount = new Decimal(0)
    let invalidAmount = new Decimal(0)
    let duplicateAmount = new Decimal(0)

    for (let i = 0; i < parsed.rows.length; i++) {
      const rawRow = parsed.rows[i]
      const rowNumber = i + 1

      const record = adapter.normalizeRow({
        rawRow,
        mapping: body.mapping,
        organizationId: ctx.organizationId,
        rowNumber,
        paymentSourceId: paymentImport.paymentSourceId,
      })

      const validation = adapter.validateRow(record)
      const dupMatch = classifyDuplicate(record, existingPayments.map(p => ({
        id: p.id,
        utr: p.utr,
        externalReference: p.reference,
        amount: p.amount,
        receivedAt: p.paidAt,
        payerName: p.payerName,
      })))

      record.duplicateFingerprint = dupMatch.fingerprint

      let validationStatus = 'valid'
      let duplicateStatus = 'none'
      if (!validation.valid) {
        validationStatus = 'invalid'
        invalidCount++
        invalidAmount = invalidAmount.plus(record.amount)
      } else if (dupMatch.classification !== 'none') {
        validationStatus = 'duplicate'
        duplicateStatus = dupMatch.classification
        duplicateCount++
        duplicateAmount = duplicateAmount.plus(record.amount)
      } else {
        validCount++
        validAmount = validAmount.plus(record.amount)
      }
      totalAmount = totalAmount.plus(record.amount)

      rowResults.push({
        rowNumber,
        validationStatus,
        duplicateStatus,
        normalizationWarnings: record.normalizationWarnings,
        issues: validation.issues.map(i => ({ code: i.code, message: i.message, fieldName: i.fieldName, severity: i.severity })),
        normalizedData: {
          utr: record.utr,
          externalReference: record.externalReference,
          payerName: record.payerName,
          payerPhone: record.payerPhone,
          amount: record.amount.toString(),
          currency: record.currency,
          receivedAt: record.receivedAt.toISOString(),
          originalReceivedAt: record.originalReceivedAt,
          sourceAccount: record.sourceAccount,
          description: record.description,
        },
      })
    }

    // Save rows to the database
    await db.paymentImportRow.deleteMany({ where: { importId: id } })
    await db.importValidationIssue.deleteMany({ where: { importId: id } })
    await db.duplicateCandidate.deleteMany({ where: { importId: id } })

    for (const row of rowResults) {
      const importRow = await db.paymentImportRow.create({
        data: {
          organizationId: ctx.organizationId,
          importId: id,
          rowNumber: row.rowNumber,
          rawData: JSON.stringify(parsed.rows[row.rowNumber - 1]),
          normalizedData: row.validationStatus === 'invalid' ? null : JSON.stringify(row.normalizedData),
          validationStatus: row.validationStatus,
          duplicateStatus: row.duplicateStatus,
          normalizationWarnings: JSON.stringify(row.normalizationWarnings),
        },
      })

      for (const issue of row.issues) {
        await db.importValidationIssue.create({
          data: {
            organizationId: ctx.organizationId,
            importId: id,
            rowId: importRow.id,
            rowNumber: row.rowNumber,
            errorCode: issue.code,
            errorMessage: issue.message,
            fieldName: issue.fieldName,
            severity: issue.severity,
          },
        })
      }

      if (row.duplicateStatus !== 'none') {
        await db.duplicateCandidate.create({
          data: {
            organizationId: ctx.organizationId,
            importId: id,
            rowId: importRow.id,
            rowNumber: row.rowNumber,
            fingerprint: row.normalizedData ? '' : '', // fingerprint computed in classifyDuplicate
            classification: row.duplicateStatus,
            matchingSignals: JSON.stringify([]),
            amount: row.normalizedData?.amount ? new Decimal(row.normalizedData.amount as string) : new Decimal(0),
          },
        })
      }
    }

    // Update the import record
    await db.paymentImport.update({
      where: { id },
      data: {
        status: 'preview',
        totalRows: rowResults.length,
        validRows: validCount,
        invalidRows: invalidCount,
        duplicateRows: duplicateCount,
        totalAmount,
        validAmount,
        invalidAmount,
        duplicateAmount,
        previewedAt: new Date(),
      },
    })

    return NextResponse.json({
      ok: true,
      data: {
        importId: id,
        totalRows: rowResults.length,
        validRows: validCount,
        invalidRows: invalidCount,
        duplicateRows: duplicateCount,
        totalAmount: totalAmount.toString(),
        validAmount: validAmount.toString(),
        invalidAmount: invalidAmount.toString(),
        duplicateAmount: duplicateAmount.toString(),
        rows: rowResults,
      },
    })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
