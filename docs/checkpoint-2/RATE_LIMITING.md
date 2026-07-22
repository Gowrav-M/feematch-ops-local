# Checkpoint 2 — Rate Limiting

**Date:** 2026-07-15
**Status:** Implemented — distributed (Upstash Redis) with dev in-memory fallback.

---

## 1. Architecture

### Production: Upstash Redis + @upstash/ratelimit

- Uses `@upstash/ratelimit` with `Ratelimit.slidingWindow` algorithm.
- Redis client: `@upstash/redis` (REST API, compatible with Vercel serverless).
- Redis credentials (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`) are never logged.
- **No production in-memory fallback.** If Redis env vars are missing in production, the limiter throws an error and the request is rejected with 500.

### Development: In-memory fallback

- Available only when `NODE_ENV=development` AND `ENABLE_DEV_RATE_LIMITER=true`.
- Uses a simple `Map<string, { count, resetAt }>` sliding-fixed-window.
- Does not persist across server restarts.
- Does not work across multiple instances.

---

## 2. Rate Limit Configuration

| Endpoint | Limit | Window | Key |
|----------|-------|--------|-----|
| Login (NextAuth authorize) | 5 | 15 min | `login:{email}:{ip}` |
| Password-reset request | 5 | 1 hour | `reset-req:{email}:{ip}` |
| Password-reset completion | 10 | 1 hour | `reset-comp:{ip}` |
| Invitation acceptance | 10 | 1 hour | `invite-accept:{ip}` |
| Organisation switching | 30 | 1 min | `org-switch:{userId}` |
| Razorpay webhook | 100 | 1 min | `webhook:razorpay:{ip}` |
| Cashfree webhook | 100 | 1 min | `webhook:cashfree:{ip}` |

---

## 3. Client IP Resolution

The `getClientIp()` helper resolves the client IP from request headers in this order:

1. `X-Forwarded-For` — first hop (leftmost IP). Trusted on Vercel where the edge sets this.
2. `X-Real-IP` — fallback.
3. `'unknown'` — if neither header is present.

**Trusted proxy:** Vercel's edge network sets `X-Forwarded-For` reliably. If deploying behind a different proxy (e.g., Cloudflare, nginx), ensure the proxy sets this header and strip any client-supplied values at the proxy level.

---

## 4. Environment Variables

```env
# Required in production:
UPSTASH_REDIS_REST_URL=https://your-upstash-redis.upstash.io
UPSTASH_REDIS_REST_TOKEN=your-upstash-token

# Development only:
ENABLE_DEV_RATE_LIMITER=true  # enables in-memory fallback
```

---

## 5. API

All rate-limit functions are **async** (they call Redis or the in-memory store):

```typescript
import { rateLimitLogin, rateLimitResetRequest, rateLimitResetCompletion,
         rateLimitInvitationAccept, rateLimitOrgSwitch, rateLimitWebhook,
         getClientIp } from '@/lib/rate-limiter'

// Login: 5 per 15 min per email+IP
const rl = await rateLimitLogin(email, ip)
if (!rl.ok) return 429

// Webhook: 100 per min per source
const rl = await rateLimitWebhook(`razorpay:${ip}`)
if (!rl.ok) return 429
```

---

## 6. Response Format

When rate-limited, the API returns:

```
HTTP 429 Too Many Requests
Retry-After: <seconds until reset>
Content-Type: application/json

{ "error": "too many attempts", "retryAfter": <seconds> }
```

---

## 7. Remaining Limitations

1. **No Redis in test environment** — tests use the in-memory dev fallback (`ENABLE_DEV_RATE_LIMITER=true`). Production Redis behavior is verified by the `@upstash/ratelimit` library's own tests.
2. **No per-org rate limiting** — current limits are per IP/email/user. If a single org is under attack, all orgs sharing the same IP are affected. Future enhancement: add org-scoped limits.
3. **No dynamic configuration** — limits are hardcoded. Future: make configurable per org in Settings.
