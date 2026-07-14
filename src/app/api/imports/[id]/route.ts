import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireSession, requireRole, tenant, audit, serialize } from '@/lib/session'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {

  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const { id } = await params
  const imp = await db.import.findFirst({
    where: { id, organizationId: orgId },
    include: { rows: { orderBy: { rowIndex: 'asc' } } },
  })
  if (!imp) return NextResponse.json({ error: 'not found' }, { status: 404 })
  return NextResponse.json(serialize(imp))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}

/** Rollback a committed import where safe (deletes the rows it created). */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {

  const ctx = await requireSession()
  requireRole(ctx, 'admin')
  const orgId = tenant(ctx)
  const { id } = await params
  const imp = await db.import.findFirst({ where: { id, organizationId: orgId } })
  if (!imp) return NextResponse.json({ error: 'not found' }, { status: 404 })
  if (!imp.rollbackable) return NextResponse.json({ error: 'this import type cannot be rolled back' }, { status: 400 })
  if (imp.status !== 'committed') return NextResponse.json({ error: 'only committed imports can be rolled back' }, { status: 400 })

  // For bank/upi/manual imports: delete the payments created in that window that are still unmatched
  // (Conservative rollback — only reverses unconfirmed entries.)
  if (imp.type === 'bank_statement' || imp.type === 'upi_export' || imp.type === 'manual_payment') {
    const rows = await db.importRow.findMany({ where: { importId: id, status: 'committed' } })
    for (const r of rows) {
      const data = JSON.parse(r.mappedData || '{}') as Record<string, unknown>
      const utr = (data.utr as string) || undefined
      const ref = (data.reference as string) || undefined
      if (utr) {
        await db.payment.deleteMany({ where: { organizationId: orgId, utr, status: 'unmatched' } })
      } else if (ref) {
        await db.payment.deleteMany({ where: { organizationId: orgId, reference: ref, status: 'unmatched' } })
      }
    }
  }
  await db.import.update({ where: { id }, data: { status: 'rolled_back' } })
  await audit(ctx, { action: 'import.rollback', entityType: 'import', entityId: id })
  return NextResponse.json({ ok: true })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
