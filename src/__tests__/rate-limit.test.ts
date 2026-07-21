/**
 * Rate limiter tests — verify the in-memory dev limiter and the async API.
 */
import { describe, it, expect } from 'vitest'

// We test the in-memory dev fallback by importing with dev env vars set.
// The module reads process.env at call time, so we can control it.

describe('Rate Limiter (dev in-memory fallback)', () => {
  it('allows requests up to the limit', async () => {
    // Dynamic import to pick up env vars
    const { rateLimitLogin } = await import('@/lib/rate-limiter')
    
    // In dev mode with ENABLE_DEV_RATE_LIMITER=true, this uses in-memory
    const results: boolean[] = []
    for (let i = 0; i < 5; i++) {
      const r = await rateLimitLogin('test@example.com', '127.0.0.1')
      results.push(r.ok)
    }
    expect(results.slice(0, 5).every(r => r)).toBe(true)
  })

  it('blocks requests after the limit', async () => {
    const { rateLimitLogin } = await import('@/lib/rate-limiter')
    
    // Use a unique email to get a fresh bucket
    const email = `ratelimit-test-${Date.now()}@example.com`
    // In dev mode, limit is 50 — exhaust it
    for (let i = 0; i < 50; i++) {
      await rateLimitLogin(email, '127.0.0.1')
    }
    // 51st should be blocked
    const blocked = await rateLimitLogin(email, '127.0.0.1')
    expect(blocked.ok).toBe(false)
    expect(blocked.remaining).toBe(0)
  })

  it('rateLimitWebhook allows 100 per minute', async () => {
    const { rateLimitWebhook } = await import('@/lib/rate-limiter')
    const sourceId = `test-source-${Date.now()}`
    const results: boolean[] = []
    for (let i = 0; i < 100; i++) {
      const r = await rateLimitWebhook(sourceId)
      results.push(r.ok)
    }
    expect(results.every(r => r)).toBe(true)
    // 101st should be blocked
    const blocked = await rateLimitWebhook(sourceId)
    expect(blocked.ok).toBe(false)
  })

  it('getClientIp resolves from x-forwarded-for', async () => {
    const { getClientIp } = await import('@/lib/rate-limiter')
    const ip = getClientIp({ 'x-forwarded-for': '1.2.3.4, 5.6.7.8' })
    expect(ip).toBe('1.2.3.4')
  })

  it('getClientIp resolves from x-real-ip', async () => {
    const { getClientIp } = await import('@/lib/rate-limiter')
    const ip = getClientIp({ 'x-real-ip': '9.8.7.6' })
    expect(ip).toBe('9.8.7.6')
  })

  it('getClientIp returns unknown when no headers', async () => {
    const { getClientIp } = await import('@/lib/rate-limiter')
    const ip = getClientIp({})
    expect(ip).toBe('unknown')
  })

  it('devRateLimit resetAt is a future timestamp (not double-added)', async () => {
    // Test the in-memory limiter's resetAt directly — it should be
    // Date.now() + windowMs (a future timestamp), NOT Date.now() + 2*windowMs.
    const { rateLimitWebhook } = await import('@/lib/rate-limiter')
    const before = Date.now()
    const r = await rateLimitWebhook(`reset-test-${Date.now()}`)
    const after = Date.now()
    // resetAt should be ~60 seconds in the future (windowMs = 60000)
    expect(r.resetAt).toBeGreaterThan(before)
    expect(r.resetAt).toBeLessThanOrEqual(after + 61000)
    // Must NOT be Date.now() + result.reset (which would be ~now + 2*60s)
    expect(r.resetAt).toBeLessThan(before + 120000)
  })
})
