/**
 * FeeMatch Ops — Distributed Rate Limiter (Checkpoint 2 Final).
 *
 * Uses @upstash/ratelimit + @upstash/redis for Vercel-compatible
 * distributed rate limiting. In development, an in-memory fallback
 * is available only when ENABLE_DEV_RATE_LIMITER=true.
 *
 * Production MUST have UPSTASH_REDIS_REST_URL and
 * UPSTASH_REDIS_REST_TOKEN set — there is NO silent in-memory fallback
 * in production.
 */

import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'

export interface RateLimitResult {
  ok: boolean
  remaining: number
  resetAt: number
}

// ─── Singleton limiter instances ───

let _loginLimiter: Ratelimit | null = null
let _resetRequestLimiter: Ratelimit | null = null
let _resetCompletionLimiter: Ratelimit | null = null
let _invitationAcceptLimiter: Ratelimit | null = null
let _orgSwitchLimiter: Ratelimit | null = null
let _webhookLimiter: Ratelimit | null = null

// ─── In-memory dev limiter ───

const devBuckets = new Map<string, { count: number; resetAt: number }>()

function devRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
): RateLimitResult {
  const now = Date.now()
  const bucket = devBuckets.get(key)
  if (!bucket || bucket.resetAt < now) {
    devBuckets.set(key, { count: 1, resetAt: now + windowMs })
    return { ok: true, remaining: maxRequests - 1, resetAt: now + windowMs }
  }
  if (bucket.count >= maxRequests) {
    return { ok: false, remaining: 0, resetAt: bucket.resetAt }
  }
  bucket.count++
  return { ok: true, remaining: maxRequests - bucket.count, resetAt: bucket.resetAt }
}

// ─── Redis initialisation ───

function getRedis(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN
  if (!url || !token) return null
  return new Redis({ url, token })
}

function isDevMode(): boolean {
  // In production (NODE_ENV=production), never use in-memory fallback.
  // In development or test, or when NODE_ENV is not set (e.g. npx tsx),
  // allow in-memory fallback if ENABLE_DEV_RATE_LIMITER=true.
  const nodeEnv = process.env.NODE_ENV
  const isProd = nodeEnv === 'production'
  return (
    !isProd &&
    process.env.ENABLE_DEV_RATE_LIMITER === 'true'
  )
}

function msToDuration(ms: number): string {
  if (ms >= 60 * 60 * 1000) return `${Math.floor(ms / (60 * 60 * 1000))} h`
  if (ms >= 60 * 1000) return `${Math.floor(ms / (60 * 1000))} m`
  return `${Math.floor(ms / 1000)} s`
}

function getLimiter(
  type: 'login' | 'resetRequest' | 'resetCompletion' | 'invitationAccept' | 'orgSwitch' | 'webhook',
  maxRequests: number,
  windowMs: number,
): Ratelimit | null {
  // Return cached instance
  const cache: Record<string, Ratelimit | null> = {
    login: _loginLimiter,
    resetRequest: _resetRequestLimiter,
    resetCompletion: _resetCompletionLimiter,
    invitationAccept: _invitationAcceptLimiter,
    orgSwitch: _orgSwitchLimiter,
    webhook: _webhookLimiter,
  }
  if (cache[type] !== undefined && cache[type] !== null) return cache[type]

  const redis = getRedis()
  if (!redis) {
    if (isDevMode()) return null // Use in-memory fallback
    // Production: no Redis configured — fail safely
    throw new Error(
      'Rate limiting requires UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN in production. ' +
        'Set ENABLE_DEV_RATE_LIMITER=true for local development.',
    )
  }

  const limiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(maxRequests, msToDuration(windowMs) as any),
    prefix: `fm:${type}`,
    analytics: false,
  })

  // Cache it
  switch (type) {
    case 'login': _loginLimiter = limiter; break
    case 'resetRequest': _resetRequestLimiter = limiter; break
    case 'resetCompletion': _resetCompletionLimiter = limiter; break
    case 'invitationAccept': _invitationAcceptLimiter = limiter; break
    case 'orgSwitch': _orgSwitchLimiter = limiter; break
    case 'webhook': _webhookLimiter = limiter; break
  }
  return limiter
}

// ─── Public API (async) ───

/**
 * Rate-limit login attempts.
 * 5 attempts per 15 minutes, keyed by normalized email + client IP.
 */
export async function rateLimitLogin(
  email: string,
  clientIp: string,
): Promise<RateLimitResult> {
  const normalizedEmail = email.trim().toLowerCase()
  const key = `login:${normalizedEmail}:${clientIp}`
  // In dev mode, allow more attempts for testing
  const maxReqs = isDevMode() ? 50 : 5
  return doRateLimit('login', key, maxReqs, 15 * 60 * 1000)
}

/**
 * Rate-limit password-reset requests.
 * 5 per hour, keyed by email + IP.
 */
export async function rateLimitResetRequest(
  email: string,
  clientIp: string,
): Promise<RateLimitResult> {
  const key = `reset-req:${email.trim().toLowerCase()}:${clientIp}`
  const maxReqs = isDevMode() ? 50 : 5; return doRateLimit('resetRequest', key, maxReqs, 60 * 60 * 1000)
}

/**
 * Rate-limit password-reset completion.
 * 10 per hour, keyed by IP.
 */
export async function rateLimitResetCompletion(
  clientIp: string,
): Promise<RateLimitResult> {
  const key = `reset-comp:${clientIp}`
  return doRateLimit('resetCompletion', key, 10, 60 * 60 * 1000)
}

/**
 * Rate-limit invitation acceptance.
 * 10 per hour, keyed by IP.
 */
export async function rateLimitInvitationAccept(
  clientIp: string,
): Promise<RateLimitResult> {
  const key = `invite-accept:${clientIp}`
  return doRateLimit('invitationAccept', key, 10, 60 * 60 * 1000)
}

/**
 * Rate-limit organisation switching.
 * 30 per minute, keyed by user ID.
 */
export async function rateLimitOrgSwitch(
  userId: string,
): Promise<RateLimitResult> {
  const key = `org-switch:${userId}`
  return doRateLimit('orgSwitch', key, 30, 60 * 1000)
}

/**
 * Rate-limit webhook calls.
 * 100 per minute, keyed by source ID.
 */
export async function rateLimitWebhook(
  sourceId: string,
): Promise<RateLimitResult> {
  const key = `webhook:${sourceId}`
  return doRateLimit('webhook', key, 100, 60 * 1000)
}

// ─── Internal ───

async function doRateLimit(
  type: 'login' | 'resetRequest' | 'resetCompletion' | 'invitationAccept' | 'orgSwitch' | 'webhook',
  key: string,
  maxRequests: number,
  windowMs: number,
): Promise<RateLimitResult> {
  // Development in-memory fallback
  if (isDevMode()) {
    const redis = getRedis()
    if (!redis) {
      return devRateLimit(key, maxRequests, windowMs)
    }
  }

  const limiter = getLimiter(type, maxRequests, windowMs)
  if (!limiter) {
    // Dev mode without Redis — use in-memory
    return devRateLimit(key, maxRequests, windowMs)
  }

  const result = await limiter.limit(key)
  return {
    ok: result.success,
    remaining: result.remaining,
    // result.reset is already a Unix timestamp in milliseconds — do NOT add Date.now().
    resetAt: result.reset || 0,
  }
}

/**
 * Resolve the client IP from request headers.
 * Trusts X-Forwarded-For (first hop) and X-Real-IP.
 * In production behind Vercel, X-Forwarded-For is set by the edge.
 */
export function getClientIp(headers: Headers | Record<string, string | string[] | undefined>): string {
  const get = (name: string): string | undefined => {
    if (headers instanceof Headers) return headers.get(name) || undefined
    const val = headers[name]
    return Array.isArray(val) ? val[0] : val
  }
  const xff = get('x-forwarded-for')
  if (xff) return xff.split(',')[0]!.trim()
  const xRealIp = get('x-real-ip')
  if (xRealIp) return xRealIp.trim()
  return 'unknown'
}

/**
 * Legacy sync wrapper — for callers that haven't been updated to await.
 * DEPRECATED: use the async functions above.
 */
export function rateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
): RateLimitResult {
  if (isDevMode()) {
    return devRateLimit(key, maxRequests, windowMs)
  }
  // Production: this should never be called synchronously.
  // Throw to force callers to use the async API.
  throw new Error('rateLimit() is async in production. Use rateLimitLogin(), rateLimitWebhook(), etc.')
}
