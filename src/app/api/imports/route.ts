import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import {requireSession, requireRole, tenant, audit, serialize } from '@/lib/session'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {

  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const imports = await db.import.findMany({
    where: { organizationId: orgId },
    orderBy: { createdAt: 'desc' },
    take: 50,
  })
  return NextResponse.json(serialize(imports))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}

/**
 * POST handles two phases:
 *  phase=preview (default): validate rows, return import record with row statuses
 *  phase=commit: write validated rows to tenant tables
 */
export async function POST(req: Request) {
  try {

  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const body = await req.json() as {
    type: 'students' | 'fee_ledger' | 'bank_statement' | 'upi_export' | 'manual_payment'
    fileName?: string
    phase?: 'preview' | 'commit'
    importId?: string
    rows: Record<string, unknown>[]
    mapping?: Record<string, string> // sourceColumn -> systemField
  }
  const phase = body.phase || 'preview'

  if (phase === 'preview') {
    requireRole(ctx, 'accountant')
    // Validate
    const validatedRows = body.rows.map((raw, i) => {
      const mapped = body.mapping ? mapRow(raw, body.mapping) : raw
      const errors: string[] = []
      validateRow(body.type, mapped, errors)
      return { organizationId: orgId, rowIndex: i, rawData: JSON.stringify(raw), mappedData: JSON.stringify(mapped), status: errors.length ? 'error' : 'valid', errors: JSON.stringify(errors) }
    })
    const errorRows = validatedRows.filter(r => r.status === 'error').length
    const imp = await db.import.create({
      data: {
        organizationId: orgId,
        type: body.type,
        fileName: body.fileName || null,
        status: 'validated',
        totalRows: body.rows.length,
        errorRows,
        committedRows: 0,
        rollbackable: body.type !== 'students', // students import rollback disabled (destroys history)
        createdBy: ctx.userId,
        rows: { create: validatedRows },
      },
      include: { rows: true },
    })
    return NextResponse.json(serialize(imp))
  }

  // commit phase
  requireRole(ctx, 'accountant')
  const imp = await db.import.findFirst({
    where: { id: body.importId, organizationId: orgId },
    include: { rows: true },
  })
  if (!imp) return NextResponse.json({ error: 'import not found' }, { status: 404 })

  let committed = 0
  for (const row of imp.rows) {
    if (row.status !== 'valid') continue
    const data = JSON.parse(row.mappedData || '{}') as Record<string, unknown>
    try {
      if (imp.type === 'students') {
        await db.student.create({
          data: {
            organizationId: orgId,
            studentCode: String(data.studentCode),
            name: String(data.name),
            batchId: (data.batchId as string) || null,
            branchId: (data.branchId as string) || null,
            active: true,
          },
        })
      } else if (imp.type === 'fee_ledger') {
        await db.feeInstance.create({
          data: {
            organizationId: orgId,
            studentId: String(data.studentId),
            description: String(data.description || 'Fee'),
            amount: Number(data.amount),
            dueDate: new Date(String(data.dueDate)),
            status: 'due',
          },
        })
      } else if (imp.type === 'bank_statement' || imp.type === 'upi_export') {
        // Create payment + bank transaction
        const payment = await db.payment.create({
          data: {
            organizationId: orgId,
            type: imp.type === 'upi_export' ? 'upi' : 'bank',
            amount: Number(data.amount),
            payerName: (data.payerName as string) || null,
            payerPhone: (data.payerPhone as string) || null,
            utr: (data.utr as string) || null,
            reference: (data.reference as string) || null,
            paidAt: new Date(String(data.date)),
            status: 'unmatched',
          },
        })
        await db.bankTransaction.create({
          data: {
            organizationId: orgId,
            bankImportId: (await ensureBankImport(orgId, imp.fileName || 'manual')),
            paymentId: payment.id,
            amount: Number(data.amount),
            payerName: (data.payerName as string) || null,
            utr: (data.utr as string) || null,
            reference: (data.reference as string) || null,
            date: new Date(String(data.date)),
          },
        })
      } else if (imp.type === 'manual_payment') {
        await db.payment.create({
          data: {
            organizationId: orgId,
            type: 'manual',
            amount: Number(data.amount),
            payerName: (data.payerName as string) || null,
            payerPhone: (data.payerPhone as string) || null,
            utr: (data.utr as string) || null,
            reference: (data.reference as string) || 'manual',
            paidAt: new Date(String(data.date)),
            status: 'unmatched',
          },
        })
      }
      await db.importRow.update({ where: { id: row.id }, data: { status: 'committed' } })
      committed++
    } catch (e) {
      await db.importRow.update({
        where: { id: row.id },
        data: { status: 'error', errors: JSON.stringify([(e as Error).message]) },
      })
    }
  }
  await db.import.update({
    where: { id: imp.id },
    data: { status: 'committed', committedRows: committed, committedAt: new Date() },
  })
  await audit(ctx, { action: 'import.commit', entityType: 'import', entityId: imp.id, after: { committed } })
  return NextResponse.json(serialize({ ok: true, committed }))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}

function mapRow(raw: Record<string, unknown>, mapping: Record<string, string>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [src, dest] of Object.entries(mapping)) {
    if (raw[src] !== undefined) out[dest] = raw[src]
  }
  return out
}

function validateRow(type: string, row: Record<string, unknown>, errors: string[]) {
  if (type === 'students') {
    if (!row.studentCode) errors.push('studentCode required')
    if (!row.name) errors.push('name required')
    if (row.phone && !/^[\d\s+()-]{8,15}$/.test(String(row.phone))) errors.push('invalid phone')
  } else if (type === 'bank_statement' || type === 'upi_export') {
    if (!Number(row.amount) || Number(Number(row.amount)) <= 0) errors.push('amount must be positive')
    if (!row.date) errors.push('date required')
    if (isNaN(new Date(String(row.date)).getTime())) errors.push('invalid date')
  } else if (type === 'fee_ledger') {
    if (!row.studentId) errors.push('studentId required')
    if (!Number(row.amount) || Number(Number(row.amount)) <= 0) errors.push('amount must be positive')
    if (!row.dueDate) errors.push('dueDate required')
  }
}

async function ensureBankImport(orgId: string, fileName: string) {
  const existing = await db.bankImport.findFirst({ where: { organizationId: orgId, fileName } })
  if (existing) return existing.id
  const bi = await db.bankImport.create({ data: { organizationId: orgId, fileName, rowCount: 0, status: 'complete' } })
  return bi.id
}
