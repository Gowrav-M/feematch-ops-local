import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import {requireSession, requireRole, tenant, audit, ForbiddenError, num } from '@/lib/session'

export const dynamic = 'force-dynamic'

/**
 * Bulk actions on payments. Supported actions:
 * - mark_duplicate: mark selected payments as duplicate + raise exceptions
 * - mark_refund: mark selected as refund + raise exceptions
 * - mark_unresolved: mark selected as unresolved
 * - add_note: add a note to each selected payment
 * - send_reminder: queue a WhatsApp reminder for matched students (consent-gated)
 *
 * Role requirements: accountant+ for duplicate/refund, reviewer+ for unresolved,
 * accountant+ for note, accountant+ for reminder. All audited.
 */
export async function POST(req: Request) {
  try {
    const ctx = await requireSession()
    const orgId = tenant(ctx)
    const body = await req.json() as {
      action: 'mark_duplicate' | 'mark_refund' | 'mark_unresolved' | 'add_note' | 'send_reminder'
      paymentIds: string[]
      note?: string
    }

    if (!body.paymentIds?.length) return NextResponse.json({ error: 'no payments selected' }, { status: 400 })
    if (body.paymentIds.length > 100) return NextResponse.json({ error: 'max 100 payments per bulk action' }, { status: 400 })

    // Verify all payments belong to this org (tenant isolation)
    const payments = await db.payment.findMany({
      where: { id: { in: body.paymentIds }, organizationId: orgId },
      include: { matches: { where: { status: 'confirmed' }, include: { student: { include: { consents: true, contacts: true } } } } },
    })
    if (payments.length !== body.paymentIds.length) {
      return NextResponse.json({ error: 'some payments not found in this organization' }, { status: 404 })
    }

    let affected = 0
    const errors: string[] = []

    switch (body.action) {
      case 'mark_duplicate': {
        requireRole(ctx, 'accountant')
        for (const p of payments) {
          await db.payment.update({ where: { id: p.id }, data: { status: 'duplicate' } })
          await db.exception.create({
            data: {
              organizationId: orgId, type: 'duplicate_utr', severity: 'critical',
              paymentId: p.id, assignedTo: ctx.userId, status: 'open',
              suggestedAction: 'Bulk-marked as duplicate. Verify with bank.',
            },
          })
          affected++
        }
        break
      }
      case 'mark_refund': {
        requireRole(ctx, 'accountant')
        for (const p of payments) {
          await db.payment.update({ where: { id: p.id }, data: { status: 'refund' } })
          await db.exception.create({
            data: {
              organizationId: orgId, type: 'possible_refund', severity: 'high',
              paymentId: p.id, assignedTo: ctx.userId, status: 'open',
              suggestedAction: 'Bulk-marked for refund verification.',
            },
          })
          affected++
        }
        break
      }
      case 'mark_unresolved': {
        requireRole(ctx, 'reviewer')
        for (const p of payments) {
          await db.payment.update({ where: { id: p.id }, data: { status: 'unresolved', notes: body.note ? `${p.notes || ''}\n[bulk] ${body.note}` : p.notes } })
          affected++
        }
        break
      }
      case 'add_note': {
        requireRole(ctx, 'accountant')
        if (!body.note) return NextResponse.json({ error: 'note required' }, { status: 400 })
        for (const p of payments) {
          await db.payment.update({ where: { id: p.id }, data: { notes: `${p.notes || ''}\n[bulk] ${body.note}`.trim() } })
          affected++
        }
        break
      }
      case 'send_reminder': {
        requireRole(ctx, 'accountant')
        const template = await db.messageTemplate.findFirst({ where: { organizationId: orgId, key: 'remaining' } })
        if (!template) { errors.push('reminder template not found'); break }
        for (const p of payments) {
          const match = p.matches[0]
          if (!match) { errors.push(`payment ${p.id}: no confirmed match`); continue }
          const student = match.student
          const consent = student.consents.find(c => c.channel === 'whatsapp')
          if (!consent || consent.status === 'denied' || consent.status === 'opted_out') {
            errors.push(`student ${student.studentCode}: consent denied`)
            continue
          }
          const contact = student.contacts.find(c => c.isPrimary) || student.contacts[0]
          if (!contact) { errors.push(`student ${student.studentCode}: no contact`); continue }
          const fis = await db.feeInstance.findMany({ where: { organizationId: orgId, studentId: student.id, status: { in: ['due', 'partial', 'overdue'] } } })
          const remaining = fis.reduce((s, f) => s + (num(f.amount) - num(f.paidAmount) - num(f.discount) - num(f.scholarship) - num(f.waiver)), 0)
          if (remaining <= 0) { errors.push(`student ${student.studentCode}: no outstanding balance`); continue }
          const rendered = template.body
            .replaceAll('{{parent_name}}', contact.name)
            .replaceAll('{{student_name}}', student.name)
            .replaceAll('{{student_code}}', student.studentCode)
            .replaceAll('{{remaining}}', String(remaining))
            .replaceAll('{{due_date}}', fis[0]?.dueDate ? new Date(fis[0].dueDate).toLocaleDateString('en-IN') : 'soon')
          await db.messageLog.create({
            data: {
              organizationId: orgId, templateId: template.id, templateKey: 'remaining',
              studentId: student.id, paymentId: p.id, recipientPhone: contact.phone,
              body: rendered, deliveryState: 'queued', costCategory: 'reminder', sentBy: ctx.userId,
            },
          })
          affected++
        }
        break
      }
      default:
        return NextResponse.json({ error: 'unknown action' }, { status: 400 })
    }

    await audit(ctx, {
      action: `payment.bulk.${body.action}`,
      entityType: 'payment',
      after: { paymentIds: body.paymentIds, affected, errors, note: body.note },
    })

    return NextResponse.json({ ok: true, affected, errors })
  } catch (e) {
    if (e instanceof ForbiddenError) return NextResponse.json({ error: 'forbidden', required: e.required, your: e.your }, { status: 403 })
    throw e
  }
}
