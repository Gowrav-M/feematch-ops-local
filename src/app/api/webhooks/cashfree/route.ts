import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import crypto from 'crypto'
import { apiError, parseBody, webhookEnvelopeSchema } from '@/lib/validation'
import { handleApiError } from '@/lib/api-handler'
import { rateLimitWebhook, getClientIp } from '@/lib/rate-limiter'

export const dynamic = 'force-dynamic'

function clientIp(req: Request): string {
  const xff = req.headers.get('x-forwarded-for')
  if (xff) return xff.split(',')[0]!.trim()
  return req.headers.get('x-real-ip') || 'unknown'
}

/**
 * Cashfree webhook (Checkpoint 2 — security hardened).
 *
 * CRITICAL FIX C3 + C5:
 *   - No `webhookSecret` fallback string. If no source has a secret
 *     configured, the route returns 400 (instead of falling back to the
 *     hardcoded `'demo_wh_secret_replace_in_prod'` string).
 *   - The organisation is resolved from the matching `PaymentSource` —
 *     NOT from the request body. An attacker cannot choose the target org.
 *   - Signature comparison uses `crypto.timingSafeEqual` to prevent
 *     timing attacks.
 *   - Replay protection: idempotent on `gatewayEventId` (already
 *     indexed). A replayed event finds the existing payment and returns
 *     200 with `idempotent: true` without creating a duplicate.
 */
export async function POST(req: Request) {
  try {

  // Rate-limit: 100 / minute / source — defends against a single
  // misconfigured or compromised source from flooding us. Legitimate
  // webhook bursts (e.g. batch settlements) are well under this cap.
  const ip = getClientIp(req.headers)
  const rl = await rateLimitWebhook(`cashfree:${ip}`)
  if (!rl.ok) {
    const ra = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000))
    return NextResponse.json(
      { error: 'rate limited', retryAfter: ra },
      { status: 429, headers: { 'Retry-After': String(ra) } }
    )
  }

  const raw = await req.text()
  const signature = req.headers.get('x-cashfree-signature') || ''

  // Validate envelope shape. We do NOT read `organizationId` from the body.
  let body: Record<string, unknown>
  try {
    body = JSON.parse(raw)
  } catch {
    return apiError('invalid JSON body', 400)
  }
  const parsed = parseBody(webhookEnvelopeSchema, body)
  if (!parsed.ok) return parsed.response

  // Resolve the org by matching the signature against every Cashfree
  // PaymentSource that has a webhookSecret configured.
  const sources = await db.paymentSource.findMany({
    where: { provider: 'cashfree', active: true, NOT: { webhookSecret: null } },
    select: { id: true, organizationId: true, webhookSecret: true },
  })
  if (sources.length === 0) {
    return apiError('no cashfree source configured', 400)
  }

  let matchedSource: { id: string; organizationId: string } | null = null
  const sigBuf = Buffer.from(signature)
  for (const src of sources) {
    if (!src.webhookSecret) continue
    const expected = crypto.createHmac('sha256', src.webhookSecret).update(raw).digest('hex')
    const expBuf = Buffer.from(expected)
    // Length check before timingSafeEqual (it throws on length mismatch).
    if (sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf)) {
      matchedSource = src
      break
    }
  }
  if (!matchedSource) {
    return NextResponse.json({ error: 'invalid signature' }, { status: 401 })
  }

  // Idempotency: reject duplicate event_id (replay protection).
  const eventId =
    (typeof parsed.value.event_id === 'string' && parsed.value.event_id) ||
    (typeof (body.data as { payment?: { payment_id?: string } })?.payment?.payment_id === 'string' &&
      (body.data as { payment: { payment_id: string } }).payment.payment_id) ||
    crypto.randomUUID()

  const existing = await db.payment.findFirst({
    where: { organizationId: matchedSource.organizationId, gatewayEventId: eventId },
    select: { id: true },
  })
  if (existing) {
    // Replay protection: same eventId seen twice → 409 Conflict.
    return NextResponse.json(
      { ok: true, idempotent: true, paymentId: existing.id, error: 'duplicate event_id' },
      { status: 409 }
    )
  }

  const p = (body.data as { payment?: { payment_amount?: number; payment_source?: string; customer?: { customer_phone?: string; customer_email?: string } } })?.payment
  const payment = await db.payment.create({
    data: {
      organizationId: matchedSource.organizationId,
      sourceId: matchedSource.id,
      type: 'gateway',
      amount: p?.payment_amount ? Number(p.payment_amount) : 0,
      payerName: p?.customer?.customer_email || null,
      payerPhone: p?.customer?.customer_phone || null,
      utr: typeof (body.data as { payment?: { payment_id?: string } })?.payment?.payment_id === 'string' ? (body.data as { payment: { payment_id: string } }).payment.payment_id : null,
      reference: p?.payment_source || null,
      paidAt: new Date(),
      status: 'unmatched',
      gatewayEventId: eventId,
    },
  })

  await db.auditLog.create({
    data: {
      organizationId: matchedSource.organizationId,
      action: 'webhook.cashfree.payment_created',
      entityType: 'payment',
      entityId: payment.id,
      after: raw,
    },
  })

  return NextResponse.json({ ok: true, paymentId: payment.id })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
