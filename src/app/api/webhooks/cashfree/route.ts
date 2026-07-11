import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import crypto from 'crypto'

export const dynamic = 'force-dynamic'

/** Cashfree webhook — same safety contract as Razorpay. */
export async function POST(req: Request) {
  const raw = await req.text()
  const signature = req.headers.get('x-cashfree-signature') || ''
  const body = JSON.parse(raw) as {
    data?: { payment?: { payment_id?: string; payment_amount?: number; payment_currency?: string; payment_source?: string; customer?: { customer_phone?: string; customer_email?: string } } }
    event?: string
    // Synthetic envelope for demo
    organizationId?: string
    event_id?: string
  }

  const orgId = body.organizationId
  if (!orgId) return NextResponse.json({ error: 'missing organizationId' }, { status: 400 })

  const source = await db.paymentSource.findFirst({ where: { organizationId: orgId, provider: 'cashfree' } })
  // Allow demo without cashfree source — use razorpay secret fallback for signature
  const secret = source?.webhookSecret || 'demo_wh_secret_replace_in_prod'
  const expected = crypto.createHmac('sha256', secret).update(raw).digest('hex')
  if (!crypto.timingSafeEqual(Buffer.from(signature || 'x'), Buffer.from(expected))) {
    return NextResponse.json({ error: 'invalid signature' }, { status: 401 })
  }

  const eventId = body.event_id || body.data?.payment?.payment_id || crypto.randomUUID()
  const existing = await db.payment.findFirst({ where: { organizationId: orgId, gatewayEventId: eventId } })
  if (existing) return NextResponse.json({ ok: true, idempotent: true })

  const p = body.data?.payment
  const payment = await db.payment.create({
    data: {
      organizationId: orgId,
      sourceId: source?.id || null,
      type: 'gateway',
      amount: p?.payment_amount ? Number(p.payment_amount) : 0,
      payerName: p?.customer?.customer_email || null,
      payerPhone: p?.customer?.customer_phone || null,
      utr: p?.payment_id,
      reference: p?.payment_source || null,
      paidAt: new Date(),
      status: 'unmatched',
      gatewayEventId: eventId,
    },
  })

  await db.auditLog.create({
    data: {
      organizationId: orgId,
      action: 'webhook.cashfree.payment_created',
      entityType: 'payment',
      entityId: payment.id,
      after: raw,
    },
  })

  return NextResponse.json({ ok: true, paymentId: payment.id })
}
