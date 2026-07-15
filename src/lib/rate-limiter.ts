/**
 * FeeMatch Ops — In-memory rate limiter (Checkpoint 3).
 *
 * Sliding-fixed-window per-key bucket. Production should swap this for
 * Upstash/Redis so the limit is shared across instances — the API is
 * intentionally identical so the swap is a one-line change.
 *
 * Each bucket holds a `count` and a `resetAt` (epoch ms). On the first
 * request after `resetAt` the bucket is recreated.
 */

const buckets = new Map<string, { count: number; resetAt: number }>()

export interface RateLimitResult {
  ok: boolean
  remaining: number
  resetAt: number
}

export function rateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now()
  const bucket = buckets.get(key)
  if (!bucket || bucket.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs })
    return { ok: true, remaining: maxRequests - 1, resetAt: now + windowMs }
  }
  if (bucket.count >= maxRequests) {
    return { ok: false, remaining: 0, resetAt: bucket.resetAt }
  }
  bucket.count++
  return { ok: true, remaining: maxRequests - bucket.count, resetAt: bucket.resetAt }
}

/** Test helper: clear every bucket. Not exported to application code via index. */
export function __resetRateLimiterForTests(): void {
  buckets.clear()
}

/** Convert a rate-limit result into a `Retry-After` header value (seconds). */
export function retryAfterSeconds(resetAt: number): number {
  const s = Math.ceil((resetAt - Date.now()) / 1000)
  return s > 0 ? s : 1
}
