import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import {requireSession, tenant, serialize, num } from '@/lib/session'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

/**
 * Returns a timeline of status changes and key events for a payment.
 * Sources: audit log entries for this payment + payment matches + exceptions + allocations.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {

  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const { id } = await params

  const payment = await db.payment.findFirst({ where: { id, organizationId: orgId } })
  if (!payment) return NextResponse.json({ error: 'payment not found' }, { status: 404 })

  const [auditLogs, matches, exceptions, allocations, screenshots, messageLogs] = await Promise.all([
    db.auditLog.findMany({
      where: { organizationId: orgId, entityId: id, entityType: 'payment' },
      orderBy: { createdAt: 'asc' },
    }),
    db.paymentMatch.findMany({
      where: { paymentId: id, organizationId: orgId },
      include: { student: true },
      orderBy: { createdAt: 'asc' },
    }),
    db.exception.findMany({
      where: { paymentId: id, organizationId: orgId },
      orderBy: { createdAt: 'asc' },
    }),
    db.paymentAllocation.findMany({
      where: { paymentId: id, organizationId: orgId },
      include: { feeInstance: { include: { student: true } } },
      orderBy: { createdAt: 'asc' },
    }),
    db.screenshotDocument.findMany({
      where: { organizationId: orgId, linkedPaymentId: id },
      orderBy: { createdAt: 'asc' },
    }),
    db.messageLog.findMany({
      where: { paymentId: id, organizationId: orgId },
      orderBy: { createdAt: 'asc' },
    }),
  ])

  type TimelineEvent = {
    id: string
    timestamp: string
    type: 'created' | 'matched' | 'unmatched' | 'split' | 'duplicate' | 'refund' | 'unresolved' | 'note' | 'exception' | 'allocation' | 'screenshot' | 'message' | 'undo' | 'action'
    title: string
    description: string
    actor?: string
    severity?: 'info' | 'success' | 'warning' | 'error'
  }

  const events: TimelineEvent[] = []

  // Payment creation
  events.push({
    id: `created-${payment.id}`,
    timestamp: payment.createdAt.toISOString(),
    type: 'created',
    title: 'Payment received',
    description: `${num(payment.amount)} from ${payment.payerName || 'unknown payer'} via ${payment.type}`,
    severity: 'info',
  })

  // Audit log events
  for (const log of auditLogs) {
    const action = log.action
    let type: TimelineEvent['type'] = 'action'
    // Default title — only used if no specific branch below matches. We
    // intentionally leave it empty for actions we don't recognise so we
    // never fall back to the raw "receipt.generate" → "Receipt Generate"
    // formatting that leaks internal action names to operators.
    let title = 'Action recorded'
    let severity: TimelineEvent['severity'] = 'info'

    if (action.includes('match.confirm')) { type = 'matched'; title = 'Match confirmed'; severity = 'success' }
    else if (action.includes('match.undo')) { type = 'undo'; title = 'Match undone'; severity = 'warning' }
    else if (action.includes('reject_match') || action.includes('match.reject')) { type = 'unmatched'; title = 'Match rejected'; severity = 'warning' }
    else if (action.includes('split')) { type = 'split'; title = 'Payment split'; severity = 'info' }
    else if (action.includes('duplicate')) { type = 'duplicate'; title = 'Marked as duplicate'; severity = 'error' }
    else if (action.includes('refund')) { type = 'refund'; title = 'Marked for refund'; severity = 'warning' }
    else if (action.includes('unresolved')) { type = 'unresolved'; title = 'Marked unresolved'; severity = 'warning' }
    else if (action.includes('note')) { type = 'note'; title = 'Note added'; severity = 'info' }
    else if (action.includes('batch_confirm')) { type = 'matched'; title = 'Auto-confirmed (batch)'; severity = 'success' }
    else if (action.includes('receipt.generate') || action.includes('receipt')) { type = 'action'; title = 'Receipt generated'; severity = 'success' }
    else if (action.includes('screenshot.upload')) { type = 'screenshot'; title = 'Screenshot uploaded'; severity = 'info' }
    else if (action.includes('webhook')) { type = 'action'; title = 'Gateway webhook received'; severity = 'info' }

    events.push({
      id: `audit-${log.id}`,
      timestamp: log.createdAt.toISOString(),
      type,
      title,
      description: formatAuditDescription(action, log.after, log.before, matches, allocations),
      actor: log.actorName || undefined,
      severity,
    })
  }

  // Match events
  for (const m of matches) {
    if (m.status === 'confirmed' && m.confirmedAt) {
      // Already covered by audit log, skip to avoid duplicates
    } else if (m.status === 'rejected') {
      events.push({
        id: `match-rejected-${m.id}`,
        timestamp: m.createdAt.toISOString(),
        type: 'unmatched',
        title: 'Match rejected',
        description: m.student?.name ? `Rejected match to ${m.student.name}` : 'Match rejected',
        severity: 'warning',
      })
    }
  }

  // Exception events
  for (const ex of exceptions) {
    events.push({
      id: `exception-${ex.id}`,
      timestamp: ex.createdAt.toISOString(),
      type: 'exception',
      title: `Exception: ${ex.type.replace(/_/g, ' ')}`,
      description: ex.suggestedAction || '',
      severity: ex.severity === 'critical' ? 'error' : ex.severity === 'high' ? 'warning' : 'info',
    })
  }

  // Allocation events
  for (const alloc of allocations) {
    events.push({
      id: `alloc-${alloc.id}`,
      timestamp: alloc.createdAt.toISOString(),
      type: 'allocation',
      title: 'Fee allocated',
      description: `₹${num(alloc.amount)} allocated to ${alloc.feeInstance?.description || 'fee instance'} for ${alloc.feeInstance?.student?.name || 'student'}`,
      severity: 'success',
    })
  }

  // Screenshot events
  for (const ss of screenshots) {
    events.push({
      id: `screenshot-${ss.id}`,
      timestamp: ss.createdAt.toISOString(),
      type: 'screenshot',
      title: 'Screenshot uploaded',
      description: ss.fileName,
      severity: 'info',
    })
  }

  // Message events
  for (const msg of messageLogs) {
    events.push({
      id: `message-${msg.id}`,
      timestamp: msg.createdAt.toISOString(),
      type: 'message',
      title: `WhatsApp: ${msg.templateKey.replace(/_/g, ' ')}`,
      description: msg.deliveryState,
      severity: msg.deliveryState === 'delivered' || msg.deliveryState === 'read' ? 'success' : msg.deliveryState === 'failed' ? 'error' : 'info',
    })
  }

  // Sort by timestamp
  events.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())

  return NextResponse.json(serialize({ paymentId: id, currentStatus: payment.status, events }))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}

function formatAuditDescription(action: string, after: string | null, before: string | null, matches: any[], allocations: any[]): string {
  try {
    const afterData = after ? JSON.parse(after) : null
    const beforeData = before ? JSON.parse(before) : null

    if (action.includes('match.confirm') || action.includes('batch_confirm')) {
      const studentName = afterData?.studentName || matches.find(m => m.status === 'confirmed')?.student?.name || 'student'
      return `Payment matched to ${studentName}`
    }
    if (action.includes('match.undo')) {
      return `Match reversed — payment returned to unmatched`
    }
    if (action.includes('split')) {
      const allocs = afterData?.allocations
      if (Array.isArray(allocs) && allocs.length > 0) {
        return `Payment split across ${allocs.length} fee instance${allocs.length > 1 ? 's' : ''}`
      }
      return `Payment split across fee instances`
    }
    if (action.includes('duplicate')) {
      return `Payment flagged as duplicate — exception raised`
    }
    if (action.includes('refund')) {
      return `Payment flagged for refund verification`
    }
    if (action.includes('unresolved')) {
      return `Payment kept unresolved for further review`
    }
    if (action.includes('note')) {
      return `Note added to payment`
    }
    if (action.includes('receipt.generate') || action.includes('receipt')) {
      return `Receipt generated`
    }
    if (action.includes('screenshot.upload')) {
      const count = afterData?.fieldsExtracted
      return `Screenshot uploaded — ${count || ''} fields extracted`.replace('—  fields', '— fields')
    }
    if (action.includes('bulk')) {
      return afterData?.note ? `Bulk action: ${afterData.note}` : `Bulk action applied`
    }
    // Default: try to make it readable
    if (afterData && typeof afterData === 'object') {
      const keys = Object.keys(afterData)
      if (keys.includes('studentName')) return `Matched to ${afterData.studentName}`
      if (keys.includes('status')) return `Status changed to ${afterData.status}`
      if (keys.includes('note')) return `Note: ${afterData.note}`
    }
    return ''
  } catch {
    return ''
  }
}
