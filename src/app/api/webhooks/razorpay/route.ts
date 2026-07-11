import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import crypto from 'crypto'

export const dynamic = 'force-dynamic'

/**
 * Razorpay webhook. Verifies signature, stores raw payload, idempotent on event_id.
 * Never trusts frontend callbacks — only this webhook (or bank import, or authorised
 * manual entry) confirms a payment.
 */
export async function POST(req: Request) {
  const raw = await req.text()
  const signature = req.headers.get('x-razorpay-signature') || ''
  const body = JSON.parse(raw) as {
    event?: string
    entity?: string
    account_id?: string
    contains?: unknown[]
    payload?: {
      payment?: { entity?: { id?: string; amount?: number; method?: string; notes?: Record<string, string>; contact?: string; email?: string; fee?: number; status?: string; created_at?: number } }
    }
    // Synthetic envelope for demo
    organizationId?: string
    event_id?: string
  }

  // Demo mode: accept a synthetic envelope with organizationId + event_id for testing
  const orgId = body.organizationId
  if (!orgId) return NextResponse.json({ error: 'missing organizationId' }, { status: 400 })

  const source = await db.paymentSource.findFirst({ where: { organizationId: orgId, provider: 'razorpay' } })
  if (!source?.webhookSecret) return NextResponse.json({ error: 'no razorpay source configured' }, { status: 400 })

  // Verify HMAC signature
  const expected = crypto.createHmac('sha256', source.webhookSecret).update(raw).digest('hex')
  if (!crypto.timingSafeEqual(Buffer.from(signature || 'x'), Buffer.from(expected))) {
    return NextResponse.json({ error: 'invalid signature' }, { status: 401 })
  }

  // Idempotency: reject duplicate event_id
  const eventId = body.event_id || body.payload?.payment?.entity?.id || crypto.randomUUID()
  const existing = await db.payment.findFirst({ where: { organizationId: orgId, gatewayEventId: eventId } })
  if (existing) {
    return NextResponse.json({ ok: true, idempotent: true, message: 'duplicate event ignored' })
  }

  const p = body.payload?.payment?.entity
  if (!p) return NextResponse.json({ error: 'no payment entity' }, { status: 400 })

  const amount = p.amount ? p.amount / 100 : 0 // Razorpay sends paise
  const studentCode = p.notes?.student_code || p.notes?.studentCode

  const payment = await db.payment.create({
    data: {
      organizationId: orgId,
      sourceId: source.id,
      type: 'gateway',
      amount,
      payerName: p.contact || p.email || null,
      payerPhone: p.contact || null,
      utr: p.id,
      reference: studentCode || null,
      paidAt: p.created_at ? new Date(p.created_at * 1000) : new Date(),
      status: 'unmatched',
      gatewayEventId: eventId,
    },
  })

  await db.auditLog.create({
    data: {
      organizationId: orgId,
      action: 'webhook.razorpay.payment_created',
      entityType: 'payment',
      entityId: payment.id,
      after: raw,
    },
  })

  return NextResponse.json({ ok: true, paymentId: payment.id })
}
