# Checkpoint 3 — Remaining Risks

## 1. PostgreSQL not installed system-wide

**Risk**: The project depends on `embedded-postgres` (npm) which bundles PostgreSQL 18 binaries. The binaries require ICU 60 shared libraries that are not in the system's default library path.

**Mitigation**:
- `scripts/start-postgres.ts` sets `LD_LIBRARY_PATH` before spawning any postgres binary.
- The test harness (`src/__tests__/financial/test-harness.ts`) does the same.
- In production (Vercel + Supabase), PostgreSQL is provided as a service — no embedded binaries needed.

**Impact if unmitigated**: Dev server and tests cannot connect to PostgreSQL. The `.env` file points to `postgresql://postgres@127.0.0.1:5433/feematch_dev` which requires the embedded cluster to be running.

## 2. RLS still not active

**Risk**: Server-side scoping (`requireOrganisationContext()`) is the only tenant isolation enforcement. A bug in any query's `where` clause could leak data across tenants.

**Mitigation**:
- Every tenant-scoped query includes `organizationId: ctx.organizationId`.
- The Checkpoint 2 tenant-isolation tests verify cross-tenant access is rejected.
- The Checkpoint 3 cross-tenant test verifies that `allocatePayment` with another org's payment returns `NOT_FOUND_PAYMENT`.

**Impact if unmitigated**: Cross-tenant data leakage. This is a Checkpoint 2 leftover; Checkpoint 3 does not change the risk profile.

## 3. Rate limiter uses memory in dev

**Risk**: In development, the rate limiter falls back to in-memory storage. In production, this would not work across multiple Vercel serverless instances.

**Mitigation**:
- `ENABLE_DEV_RATE_LIMITER=true` must be set explicitly in dev.
- Production requires `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`.

**Impact if unmitigated**: Rate limiting is per-instance in production without Redis. Checkpoint 3 does not change this.

## 4. Message delivery still uses `setTimeout`

**Risk**: Message sending is faked with `setTimeout` — messages are not actually delivered.

**Mitigation**: None (deferred to a future Inngest checkpoint).

**Impact if unmitigated**: No actual WhatsApp/SMS delivery. Checkpoint 3 does not address this.

## 5. `/api/payments/bulk` uses inline status updates

**Risk**: The bulk endpoint's `mark_duplicate` and `mark_refund` actions set `status='duplicate'`/`status='refund'` directly, without going through the financial service layer.

**Mitigation**:
- These are "flag for investigation" actions, not confirmed duplicates or actual refunds.
- A confirmed duplicate (via `markPaymentDuplicate`) requires an `originalPaymentId`.
- An actual refund (via `issueRefund`) requires an `amount` and `reason`.
- The bulk endpoint's actions are status flags that raise exceptions for human review.

**Impact if unmitigated**: The bulk endpoint can mark payments as `duplicate` without an audit trail linking them to an original payment. This is acceptable for the "flag" use case but should be documented.

## 6. Webhooks create payments directly

**Risk**: The Cashfree and Razorpay webhook handlers create payments via `db.payment.create` rather than the `createPayment` financial command.

**Mitigation**:
- Webhooks are already idempotent via `gatewayEventId`.
- The webhook handlers verify the webhook signature and parse the org from the PaymentSource (Checkpoint 2 fix C5).
- A future refactor could route webhook payment creation through `createPayment` for consistency.

**Impact if unmitigated**: Webhook-created payments don't get the financial service layer's audit event. They do get a Checkpoint 2 `audit()` call, so the audit trail is preserved.

## 7. Production build requires `NEXTAUTH_SECRET`

**Risk**: The build fails if `NEXTAUTH_SECRET` is not set.

**Mitigation**:
- The `.env` file includes a dev-only secret.
- CI/CD must set `NEXTAUTH_SECRET` as an environment variable.

**Impact if unmitigated**: Build fails in CI without the secret. This is a Checkpoint 2 leftover.

## Priority recommendations for the next phase

1. **Activate RLS** — Add Row Level Security policies to all tenant tables in PostgreSQL. This is defense-in-depth on top of the server-side scoping.
2. **Migrate webhooks to `createPayment`** — Route webhook payment creation through the financial service layer for consistent audit events.
3. **Add `reverseCreditConsumption` command** — Allow reversing a single credit consumption without reversing the whole credit.
4. **Split `/api/payments/bulk`** — Separate the "flag for investigation" actions from any financial mutations.
5. **Add Inngest for message delivery** — Replace `setTimeout` with durable background jobs.
6. **Add Upstash Redis to CI** — Test the production rate limiter configuration.
