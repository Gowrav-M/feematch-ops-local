import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireSession, requireRole, tenant, audit, ForbiddenError } from '@/lib/session'

export const dynamic = 'force-dynamic'

/** Generic payment action: duplicate | refund | unresolved | note | request_info | reject_match */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const { id } = await params
  const { action, note } = await req.json() as { action: string; note?: string }

  const payment = await db.payment.findFirst({ where: { id, organizationId: orgId } })
  if (!payment) return NextResponse.json({ error: 'payment not found' }, { status: 404 })

  const before = { status: payment.status, notes: payment.notes }

  switch (action) {
    case 'duplicate':
    case 'refund': {
      requireRole(ctx, 'accountant')
      await db.payment.update({ where: { id: payment.id }, data: { status: action === 'duplicate' ? 'duplicate' : 'refund' } })
      await db.exception.create({
        data: {
          organizationId: orgId, type: action === 'duplicate' ? 'duplicate_utr' : 'possible_refund',
          severity: action === 'duplicate' ? 'critical' : 'high',
          paymentId: payment.id, assignedTo: ctx.userId, status: 'open',
          suggestedAction: action === 'duplicate' ? 'Mark as duplicate.' : 'Verify refund with bank.',
        },
      })
      break
    }
    case 'unresolved': {
      requireRole(ctx, 'reviewer')
      await db.payment.update({ where: { id: payment.id }, data: { status: 'unresolved', notes: note || payment.notes } })
      break
    }
    case 'note': {
      await db.payment.update({ where: { id: payment.id }, data: { notes: note || payment.notes } })
      break
    }
    case 'request_info': {
      requireRole(ctx, 'reviewer')
      await db.payment.update({ where: { id: payment.id }, data: { status: 'unresolved', notes: note ? `${payment.notes || ''}\n[info requested] ${note}` : payment.notes } })
      break
    }
    case 'reject_match': {
      requireRole(ctx, 'reviewer')
      await db.matchSuggestion.updateMany({
        where: { paymentId: payment.id, organizationId: orgId, status: 'pending' },
        data: { status: 'rejected' },
      })
      break
    }
    default:
      return NextResponse.json({ error: 'unknown action' }, { status: 400 })
  }

  await audit(ctx, {
    action: `payment.${action}`,
    entityType: 'payment',
    entityId: payment.id,
    before,
    after: { status: action, note },
  })

  return NextResponse.json({ ok: true })
  } catch (e) {
    if (e instanceof ForbiddenError) return NextResponse.json({ error: 'forbidden', required: e.required, your: e.your }, { status: 403 })
    throw e
  }
}
