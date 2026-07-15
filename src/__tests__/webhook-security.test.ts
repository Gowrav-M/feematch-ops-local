/**
 * Webhook security tests.
 *
 * Verifies for BOTH Cashfree and Razorpay webhooks:
 *   - Missing PaymentSource (no secret configured) → 400
 *   - Invalid signature → 401
 *   - Valid signature → 200
 *   - Replayed event (same eventId twice) → 200 then 409
 *   - Spoofed organizationId in body → org resolved from source, not body
 *
 * Uses the test HTTP server + test database.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import crypto from 'crypto'
import { testDb, DEV_SERVER_URL } from './test-helpers'

async function signAndPost(
  path: '/api/webhooks/cashfree' | '/api/webhooks/razorpay',
  secret: string,
  body: Record<string, unknown>,
  signatureHeader: 'x-cashfree-signature' | 'x-razorpay-signature'
): Promise<Response> {
  const raw = JSON.stringify(body)
  const signature = crypto.createHmac('sha256', secret).update(raw).digest('hex')
  return fetch(`${DEV_SERVER_URL}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      [signatureHeader]: signature,
      'x-forwarded-for': `10.0.40.${Math.floor(Math.random() * 250) + 1}`,
    },
    body: raw,
  })
}

function makeCashfreeBody(eventId: string, opts: { amount?: number; orgId?: string } = {}): Record<string, unknown> {
  return {
    event: 'PAYMENT_SUCCESS',
    event_id: eventId,
    data: {
      payment: {
        payment_id: eventId,
        payment_amount: opts.amount ?? 5000,
        payment_source: 'cashfree',
        customer: {
          customer_phone: '+919999900000',
          customer_email: 'parent@example.com',
        },
      },
      // Spoofed organizationId — webhook must ignore this.
      organizationId: opts.orgId ?? 'org_spoofed_attacker',
    },
  }
}

function makeRazorpayBody(eventId: string, opts: { amount?: number; orgId?: string } = {}): Record<string, unknown> {
  return {
    event: 'payment.captured',
    event_id: eventId,
    payload: {
      payment: {
        entity: {
          id: eventId,
          amount: (opts.amount ?? 5000) * 100, // paise
          method: 'upi',
          contact: '+919999900000',
          email: 'parent@example.com',
          status: 'captured',
          created_at: Math.floor(Date.now() / 1000),
          notes: {},
        },
      },
    },
    // Spoofed organizationId — webhook must ignore this.
    organizationId: opts.orgId ?? 'org_spoofed_attacker',
  }
}

describe('Cashfree webhook security', () => {
  const ORG_ID = 'org_demo_brightminds'
  const SECRET = 'test_cashfree_secret_for_webhook_tests'
  let sourceId: string
  // Use a unique source per test run to avoid signature collisions with seed data.
  const sourceLabel = `CF Test ${Date.now()}`

  beforeAll(async () => {
    // Create a Cashfree PaymentSource with our test secret.
    const src = await testDb.paymentSource.create({
      data: {
        organizationId: ORG_ID,
        label: sourceLabel,
        type: 'gateway',
        provider: 'cashfree',
        webhookSecret: SECRET,
        active: true,
      },
    })
    sourceId = src.id
  })

  afterAll(async () => {
    // Clean up: delete the source and any payments created.
    await testDb.payment.deleteMany({
      where: { sourceId, organizationId: ORG_ID },
    }).catch(() => {})
    await testDb.paymentSource.delete({ where: { id: sourceId } }).catch(() => {})
  })

  it('missing secret (no PaymentSource) → 400', async () => {
    // Temporarily deactivate our source so no cashfree source has a secret.
    await testDb.paymentSource.update({
      where: { id: sourceId },
      data: { active: false },
    })
    try {
      const res = await fetch(`${DEV_SERVER_URL}/api/webhooks/cashfree`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-cashfree-signature': 'whatever',
          'x-forwarded-for': '10.0.40.1',
        },
        body: JSON.stringify(makeCashfreeBody('evt_missing_secret')),
      })
      expect(res.status).toBe(400)
    } finally {
      // Reactivate.
      await testDb.paymentSource.update({
        where: { id: sourceId },
        data: { active: true },
      })
    }
  })

  it('invalid signature → 401', async () => {
    const body = makeCashfreeBody('evt_invalid_sig')
    const res = await fetch(`${DEV_SERVER_URL}/api/webhooks/cashfree`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-cashfree-signature': 'deadbeef'.repeat(8),
        'x-forwarded-for': '10.0.40.2',
      },
      body: JSON.stringify(body),
    })
    expect(res.status).toBe(401)
  })

  it('valid signature → 200', async () => {
    const eventId = `evt_valid_${Date.now()}`
    const body = makeCashfreeBody(eventId, { amount: 5000 })
    const res = await signAndPost('/api/webhooks/cashfree', SECRET, body, 'x-cashfree-signature')
    expect(res.status).toBe(200)
    const json = (await res.json()) as { paymentId: string }
    expect(json.paymentId).toBeTruthy()

    // Verify the payment was created in ORG_ID (from the source), NOT in
    // the spoofed orgId from the body.
    const payment = await testDb.payment.findUnique({ where: { id: json.paymentId } })
    expect(payment?.organizationId).toBe(ORG_ID)
    expect(payment?.organizationId).not.toBe('org_spoofed_attacker')
  })

  it('replayed event → 200 then 409', async () => {
    const eventId = `evt_replay_${Date.now()}`
    const body = makeCashfreeBody(eventId)
    const r1 = await signAndPost('/api/webhooks/cashfree', SECRET, body, 'x-cashfree-signature')
    expect(r1.status).toBe(200)
    const r2 = await signAndPost('/api/webhooks/cashfree', SECRET, body, 'x-cashfree-signature')
    expect(r2.status).toBe(409)
  })

  it('spoofed organizationId in body is ignored — org comes from source', async () => {
    const eventId = `evt_spoof_${Date.now()}`
    const body = makeCashfreeBody(eventId, { orgId: 'org_other_institute' })
    const res = await signAndPost('/api/webhooks/cashfree', SECRET, body, 'x-cashfree-signature')
    expect(res.status).toBe(200)
    const json = (await res.json()) as { paymentId: string }
    const payment = await testDb.payment.findUnique({ where: { id: json.paymentId } })
    expect(payment?.organizationId).toBe(ORG_ID) // from source, NOT body
  })
})

describe('Razorpay webhook security', () => {
  const ORG_ID = 'org_demo_brightminds'
  const SECRET = 'test_razorpay_secret_for_webhook_tests'
  let sourceId: string
  const sourceLabel = `RZ Test ${Date.now()}`

  beforeAll(async () => {
    const src = await testDb.paymentSource.create({
      data: {
        organizationId: ORG_ID,
        label: sourceLabel,
        type: 'gateway',
        provider: 'razorpay',
        webhookSecret: SECRET,
        active: true,
      },
    })
    sourceId = src.id
  })

  afterAll(async () => {
    await testDb.payment.deleteMany({
      where: { sourceId, organizationId: ORG_ID },
    }).catch(() => {})
    await testDb.paymentSource.delete({ where: { id: sourceId } }).catch(() => {})
  })

  it('missing secret (no PaymentSource) → 400', async () => {
    await testDb.paymentSource.update({
      where: { id: sourceId },
      data: { active: false },
    })
    try {
      const res = await fetch(`${DEV_SERVER_URL}/api/webhooks/razorpay`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-razorpay-signature': 'whatever',
          'x-forwarded-for': '10.0.40.3',
        },
        body: JSON.stringify(makeRazorpayBody('evt_missing_secret')),
      })
      expect(res.status).toBe(400)
    } finally {
      await testDb.paymentSource.update({
        where: { id: sourceId },
        data: { active: true },
      })
    }
  })

  it('invalid signature → 401', async () => {
    const body = makeRazorpayBody('evt_invalid_sig')
    const res = await fetch(`${DEV_SERVER_URL}/api/webhooks/razorpay`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-razorpay-signature': 'deadbeef'.repeat(8),
        'x-forwarded-for': '10.0.40.4',
      },
      body: JSON.stringify(body),
    })
    expect(res.status).toBe(401)
  })

  it('valid signature → 200', async () => {
    const eventId = `evt_valid_${Date.now()}`
    const body = makeRazorpayBody(eventId, { amount: 5000 })
    const res = await signAndPost('/api/webhooks/razorpay', SECRET, body, 'x-razorpay-signature')
    expect(res.status).toBe(200)
    const json = (await res.json()) as { paymentId: string }
    expect(json.paymentId).toBeTruthy()

    const payment = await testDb.payment.findUnique({ where: { id: json.paymentId } })
    expect(payment?.organizationId).toBe(ORG_ID)
    expect(payment?.organizationId).not.toBe('org_spoofed_attacker')
  })

  it('replayed event → 200 then 409', async () => {
    const eventId = `evt_replay_${Date.now()}`
    const body = makeRazorpayBody(eventId)
    const r1 = await signAndPost('/api/webhooks/razorpay', SECRET, body, 'x-razorpay-signature')
    expect(r1.status).toBe(200)
    const r2 = await signAndPost('/api/webhooks/razorpay', SECRET, body, 'x-razorpay-signature')
    expect(r2.status).toBe(409)
  })

  it('spoofed organizationId in body is ignored — org comes from source', async () => {
    const eventId = `evt_spoof_${Date.now()}`
    const body = makeRazorpayBody(eventId, { orgId: 'org_other_institute' })
    const res = await signAndPost('/api/webhooks/razorpay', SECRET, body, 'x-razorpay-signature')
    expect(res.status).toBe(200)
    const json = (await res.json()) as { paymentId: string }
    const payment = await testDb.payment.findUnique({ where: { id: json.paymentId } })
    expect(payment?.organizationId).toBe(ORG_ID) // from source, NOT body
  })
})
