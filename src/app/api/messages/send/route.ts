import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireSession, requireRole, tenant, audit, serialize } from '@/lib/session'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

/**
 * Send a WhatsApp message. Consent-gated: if the student has denied or opted out,
 * the send is blocked. Returns the message log entry.
 */
export async function POST(req: Request) {
  try {

  const ctx = await requireSession()
  requireRole(ctx, 'accountant')
  const orgId = tenant(ctx)
  const body = await req.json() as {
    studentId: string
    templateKey: string
    variables?: Record<string, string>
    paymentId?: string
  }

  const student = await db.student.findFirst({
    where: { id: body.studentId, organizationId: orgId },
    include: { contacts: true, consents: true },
  })
  if (!student) return NextResponse.json({ error: 'student not found' }, { status: 404 })

  const consent = student.consents.find(c => c.channel === 'whatsapp')
  if (!consent || consent.status === 'denied' || consent.status === 'opted_out') {
    await audit(ctx, { action: 'message.send.blocked', entityType: 'student', entityId: student.id, after: { reason: 'no_consent', templateKey: body.templateKey } })
    return NextResponse.json({ error: 'consent denied or not granted — message blocked', consentStatus: consent?.status || 'none' }, { status: 403 })
  }

  const template = await db.messageTemplate.findFirst({ where: { organizationId: orgId, key: body.templateKey } })
  if (!template) return NextResponse.json({ error: 'template not found' }, { status: 404 })

  // Render template with variables
  let rendered = template.body
  for (const [k, v] of Object.entries(body.variables || {})) {
    rendered = rendered.replaceAll(`{{${k}}}`, v)
  }
  // Default variables from student
  const primaryContact = student.contacts.find(c => c.isPrimary) || student.contacts[0]
  rendered = rendered
    .replaceAll('{{parent_name}}', primaryContact?.name || 'Parent')
    .replaceAll('{{student_name}}', student.name)
    .replaceAll('{{student_code}}', student.studentCode)

  const log = await db.messageLog.create({
    data: {
      organizationId: orgId,
      templateId: template.id,
      templateKey: template.key,
      studentId: student.id,
      paymentId: body.paymentId || null,
      recipientPhone: primaryContact?.phone || '',
      body: rendered,
      deliveryState: 'queued',
      costCategory: template.category,
      sentBy: ctx.userId,
    },
  })

  // Simulate async delivery transition (queued → sent → delivered)
  setTimeout(async () => {
    try {
      await db.messageLog.update({ where: { id: log.id }, data: { deliveryState: 'sent', sentAt: new Date() } })
      await db.messageLog.update({ where: { id: log.id }, data: { deliveryState: 'delivered' } })
    } catch { /* noop */ }
  }, 500)

  await audit(ctx, { action: 'message.send', entityType: 'message', entityId: log.id, after: { templateKey: template.key, studentId: student.id } })
  return NextResponse.json(serialize(log))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
