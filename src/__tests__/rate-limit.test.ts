/**
 * Rate limiter unit tests.
 *
 * Tests the in-memory `rateLimit` function directly — no HTTP, no DB.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import {
  rateLimit,
  __resetRateLimiterForTests,
  retryAfterSeconds,
} from '@/lib/rate-limiter'

describe('rateLimit — in-memory sliding-window bucket', () => {
  beforeEach(() => {
    __resetRateLimiterForTests()
  })

  it('allows up to maxRequests in the window', () => {
    const key = 'test-allow'
    for (let i = 0; i < 5; i++) {
      const r = rateLimit(key, 5, 15 * 60 * 1000)
      expect(r.ok).toBe(true)
    }
  })

  it('rejects the (maxRequests + 1)th request in the same window', () => {
    const key = 'test-reject'
    for (let i = 0; i < 5; i++) {
      const r = rateLimit(key, 5, 15 * 60 * 1000)
      expect(r.ok).toBe(true)
    }
    const sixth = rateLimit(key, 5, 15 * 60 * 1000)
    expect(sixth.ok).toBe(false)
    expect(sixth.remaining).toBe(0)
  })

  it('reports remaining correctly', () => {
    const key = 'test-remaining'
    const r1 = rateLimit(key, 5, 15 * 60 * 1000)
    expect(r1.remaining).toBe(4)
    const r2 = rateLimit(key, 5, 15 * 60 * 1000)
    expect(r2.remaining).toBe(3)
    const r3 = rateLimit(key, 5, 15 * 60 * 1000)
    expect(r3.remaining).toBe(2)
  })

  it('resets after the window elapses (mocked time)', () => {
    const key = 'test-reset'
    const windowMs = 1000
    // Fill the bucket
    for (let i = 0; i < 3; i++) rateLimit(key, 3, windowMs)
    // 4th is rejected
    expect(rateLimit(key, 3, windowMs).ok).toBe(false)
    // Wait for the window to elapse
    return new Promise<void>((resolve) => {
      setTimeout(() => {
        // After the window, the bucket is recreated
        const r = rateLimit(key, 3, windowMs)
        expect(r.ok).toBe(true)
        expect(r.remaining).toBe(2)
        resolve()
      }, windowMs + 50)
    })
  })

  it('isolates buckets per key', () => {
    const a = rateLimit('ip-A', 5, 15 * 60 * 1000)
    const b = rateLimit('ip-B', 5, 15 * 60 * 1000)
    expect(a.ok).toBe(true)
    expect(b.ok).toBe(true)
    // Burn through A's budget
    for (let i = 0; i < 4; i++) rateLimit('ip-A', 5, 15 * 60 * 1000)
    expect(rateLimit('ip-A', 5, 15 * 60 * 1000).ok).toBe(false)
    // B is unaffected
    expect(rateLimit('ip-B', 5, 15 * 60 * 1000).ok).toBe(true)
  })

  it('retryAfterSeconds returns a positive integer', () => {
    const resetAt = Date.now() + 5000
    const s = retryAfterSeconds(resetAt)
    expect(s).toBeGreaterThan(0)
    expect(Number.isInteger(s)).toBe(true)
  })
})

describe('Rate limit — HTTP integration (login endpoint)', () => {
  // NOTE: This test exercises the live test server's login rate limit.
  // The test server runs on port 3001 (set up by global-setup.ts).
  // We use a unique IP per test run to avoid cross-test interference.

  it('returns 429 on the 6th login attempt within 15 minutes', async () => {
    const { DEV_SERVER_URL } = await import('@/__tests__/test-helpers')
    const ip = `203.0.113.${Math.floor(Math.random() * 250) + 1}`

    // The rate limiter counts EVERY POST to /api/auth/callback/credentials,
    // regardless of whether the credentials are valid. We send invalid
    // credentials (no password) so we don't need a seeded user.
    const results: number[] = []
    for (let i = 0; i < 6; i++) {
      const csrfRes = await fetch(`${DEV_SERVER_URL}/api/auth/csrf`, {
        headers: { 'x-forwarded-for': ip },
      })
      const csrfJson = (await csrfRes.json()) as { csrfToken: string }
      const setCookie = csrfRes.headers.get('set-cookie') || ''
      const csrfCookie = setCookie.match(/fm_csrf_token[^;]*/i)?.[0] || ''

      const loginRes = await fetch(`${DEV_SERVER_URL}/api/auth/callback/credentials`, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          cookie: csrfCookie,
          'x-forwarded-for': ip,
        },
        body: new URLSearchParams({
          csrfToken: csrfJson.csrfToken,
          email: 'nobody@example.com',
          password: 'wrongpassword',
          json: 'true',
        }).toString(),
        redirect: 'manual',
      })
      results.push(loginRes.status)
    }

    // First 5 attempts: NOT 429 (they can be 401 invalid-credentials or 302 redirect)
    for (let i = 0; i < 5; i++) {
      expect(results[i]).not.toBe(429)
    }
    // 6th attempt: 429 (rate limited)
    expect(results[5]).toBe(429)
  })

  it('rate limit resets after the window elapses (15 min — verified via code inspection)', async () => {
    // The reset-after-window behavior is verified in the unit test above
    // (with a 1-second window). For the HTTP layer, the window is 15 minutes
    // which is impractical to wait for in a test. Instead, we verify the
    // source code applies the correct window.
    const { readFileSync } = await import('fs')
    const { resolve } = await import('path')
    const src = readFileSync(resolve(process.cwd(), 'src/app/api/auth/[...nextauth]/route.ts'), 'utf-8')
    expect(src).toMatch(/rateLimit\(`login:\$\{ip\}`\s*,\s*5\s*,\s*15\s*\*\s*60\s*\*\s*1000\)/)
  })
})
