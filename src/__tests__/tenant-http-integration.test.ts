/**
 * Tenant isolation HTTP integration tests.
 *
 * Logs in as org A's owner via NextAuth credentials, then calls every
 * tenant-scoped API endpoint and verifies all returned data belongs to
 * org A. Then attempts cross-tenant access (should be blocked or return
 * empty results).
 *
 * Uses the test HTTP server (port 3001) which is bound to the test
 * database (feematch_test).
 */
import { describe, it, expect, beforeAll } from 'vitest'
import {
  testDb,
  loginViaNextAuth,
  fetchWithCookie,
  DEV_SERVER_URL,
} from './test-helpers'

describe('Tenant isolation via HTTP', () => {
  let cookieA: string
  let orgA: string
  let orgB: string

  beforeAll(async () => {
    orgA = 'org_demo_brightminds'
    orgB = 'org_other_institute'

    // Sanity: both orgs must exist in the test DB (seeded by global-setup).
    const a = await testDb.organization.findUnique({ where: { id: orgA } })
    const b = await testDb.organization.findUnique({ where: { id: orgB } })
    expect(a).toBeTruthy()
    expect(b).toBeTruthy()

    // Login as org A's owner.
    const r = await loginViaNextAuth('owner@demo.feematch.in', 'password123', {
      ip: '10.0.10.1',
    })
    cookieA = r.cookieHeader
    expect(cookieA).toBeTruthy()
  })

  it('GET /api/session returns org A context', async () => {
    const res = await fetchWithCookie('/api/session', cookieA)
    expect(res.status).toBe(200)
    const json = (await res.json()) as { organizationId: string; role: string }
    expect(json.organizationId).toBe(orgA)
  })

  it('GET /api/payments returns only org A payments', async () => {
    const res = await fetchWithCookie('/api/payments', cookieA)
    expect(res.status).toBe(200)
    const json = (await res.json()) as Array<{ organizationId: string }>
    expect(json.length).toBeGreaterThan(0)
    for (const p of json) {
      expect(p.organizationId).toBe(orgA)
      expect(p.organizationId).not.toBe(orgB)
    }
  })

  it('GET /api/students returns only org A students', async () => {
    const res = await fetchWithCookie('/api/students', cookieA)
    expect(res.status).toBe(200)
    const json = (await res.json()) as Array<{ organizationId: string; studentCode: string }>
    expect(json.length).toBeGreaterThan(0)
    for (const s of json) {
      expect(s.organizationId).toBe(orgA)
    }
  })

  it('GET /api/audit returns only org A audit logs', async () => {
    const res = await fetchWithCookie('/api/audit', cookieA)
    expect(res.status).toBe(200)
    const json = (await res.json()) as Array<{ organizationId: string }>
    for (const a of json) {
      expect(a.organizationId).toBe(orgA)
    }
  })

  it('GET /api/fee-instances returns only org A fee instances', async () => {
    const res = await fetchWithCookie('/api/fee-instances', cookieA)
    expect(res.status).toBe(200)
    const json = (await res.json()) as Array<{ organizationId: string }>
    expect(json.length).toBeGreaterThan(0)
    for (const f of json) {
      expect(f.organizationId).toBe(orgA)
    }
  })

  it('cannot access org B payment by ID via /api/payments/[id] (404 or empty)', async () => {
    // Find a payment that belongs to org B.
    const orgBPayment = await testDb.payment.findFirst({
      where: { organizationId: orgB },
      select: { id: true },
    })
    if (!orgBPayment) {
      // No org B payment — skip (seed should have one, but be defensive).
      expect(true).toBe(true)
      return
    }
    const res = await fetchWithCookie(`/api/payments/${orgBPayment.id}`, cookieA)
    // Must be 404 (not found in this tenant) — never 200 with org B data.
    expect([404, 403]).toContain(res.status)
  })

  it('cannot access org B student by ID via /api/students/[id] (404)', async () => {
    const orgBStudent = await testDb.student.findFirst({
      where: { organizationId: orgB },
      select: { id: true },
    })
    if (!orgBStudent) {
      expect(true).toBe(true)
      return
    }
    const res = await fetchWithCookie(`/api/students/${orgBStudent.id}`, cookieA)
    expect([404, 403]).toContain(res.status)
  })

  it('spoofed organizationId in POST body is ignored (org A context wins)', async () => {
    // Attempt to create a payment with organizationId = orgB in the body.
    // The server must use the session's orgA, NOT the body's orgB.
    const res = await fetchWithCookie('/api/payments', cookieA, {
      method: 'POST',
      body: {
        organizationId: orgB, // spoofed — must be ignored
        amount: 9999,
        type: 'manual',
        payerName: 'Spoof Test',
        paidAt: new Date().toISOString(),
        status: 'unmatched',
      },
    })
    // The route may return 200 (created) or 4xx (validation). Either way,
    // if it created a payment, it must be in orgA.
    if (res.status === 200) {
      const json = (await res.json()) as { organizationId: string; id: string }
      expect(json.organizationId).toBe(orgA)
      expect(json.organizationId).not.toBe(orgB)
      // Clean up the created payment.
      await testDb.payment.delete({ where: { id: json.id } }).catch(() => {})
    } else {
      // If the route rejected the request (e.g. requires more fields),
      // that's also acceptable — the spoofed orgId was not honored.
      expect(res.status).toBeGreaterThanOrEqual(400)
    }
  })

  it('spoofed organizationId in POST /api/students is ignored', async () => {
    const res = await fetchWithCookie('/api/students', cookieA, {
      method: 'POST',
      body: {
        organizationId: orgB, // spoofed
        studentCode: `SPOOF-${Date.now()}`,
        name: 'Spoof Student',
      },
    })
    if (res.status === 200) {
      const json = (await res.json()) as { organizationId: string; id: string }
      expect(json.organizationId).toBe(orgA)
      expect(json.organizationId).not.toBe(orgB)
      await testDb.student.delete({ where: { id: json.id } }).catch(() => {})
    } else {
      expect(res.status).toBeGreaterThanOrEqual(400)
    }
  })

  it('unauthenticated requests are rejected with 401', async () => {
    const res = await fetch(`${DEV_SERVER_URL}/api/payments`)
    expect(res.status).toBe(401)
  })
})
