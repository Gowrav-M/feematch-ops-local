import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireSession, tenant, serialize } from '@/lib/session'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

/** Returns recent activity for the notifications bell: open exceptions,
 *  unmatched payments, recent audit events, and messages awaiting delivery. */
export async function GET() {
  try {

  const ctx = await requireSession()
  const orgId = tenant(ctx)

  const [openExceptions, unmatchedPayments, recentAudit, queuedMessages] = await Promise.all([
    db.exception.findMany({
      where: { organizationId: orgId, status: { in: ['open', 'in_progress'] } },
      include: { payment: { include: { matches: { where: { status: 'confirmed' }, include: { student: true } } } } },
      orderBy: { createdAt: 'desc' },
      take: 10,
    }),
    db.payment.count({ where: { organizationId: orgId, status: 'unmatched' } }),
    db.auditLog.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: 'desc' },
      take: 8,
    }),
    db.messageLog.count({ where: { organizationId: orgId, deliveryState: 'queued' } }),
  ])

  // Build a unified, sorted feed
  type FeedItem = {
    id: string
    type: 'exception' | 'audit' | 'info'
    title: string
    description: string
    severity?: string
    timestamp: string
    action?: string
    entityId?: string | null
  }
  const feed: FeedItem[] = []

  for (const ex of openExceptions) {
    feed.push({
      id: `ex-${ex.id}`,
      type: 'exception',
      title: ex.type.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
      description: ex.suggestedAction || 'Review required',
      severity: ex.severity,
      timestamp: ex.createdAt.toISOString(),
      action: 'view-reconciliation',
      entityId: ex.paymentId,
    })
  }
  for (const a of recentAudit) {
    feed.push({
      id: `au-${a.id}`,
      type: 'audit',
      title: a.action.split('.').map(s => s.charAt(0).toUpperCase() + s.slice(1)).join(' '),
      description: `${a.actorName || 'System'} · ${a.entityType}`,
      timestamp: a.createdAt.toISOString(),
      action: 'view-audit',
      entityId: a.entityId,
    })
  }

  feed.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())

  return NextResponse.json(serialize({
    feed: feed.slice(0, 15),
    summary: {
      openExceptions: openExceptions.length,
      unmatchedPayments,
      queuedMessages,
      total: openExceptions.length + unmatchedPayments + queuedMessages,
    },
  }))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
