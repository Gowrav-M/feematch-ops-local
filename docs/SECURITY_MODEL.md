# FeeMatch Ops — Security Model

**Date:** 2026-07-14
**Status:** Proposed (Checkpoint 1)

---

## 1. Current Security Posture (from audit)

The application has **5 critical, 7 high, 8 medium, and 5 low** security vulnerabilities. The most severe:

1. Auto-provisioned demo session with owner role — any anonymous visitor gets full access.
2. Role escalation via `/api/session` POST — `body.role` used directly.
3. Cashfree webhook secret fallback to hardcoded demo string.
4. Receipt HTML XSS — unescaped DB values in HTML.
5. Webhook `organizationId` taken from request body.

---

## 2. Security Requirements (production)

### 2.1 Secrets Management
- No secrets committed to source control.
- `.env.example` documents all required env vars with placeholder values.
- Secrets encrypted at rest using platform facilities (Supabase Vault, Vercel env vars, or AWS Secrets Manager).
- `PaymentSource.webhookSecret` encrypted at rest in the database.
- No secrets logged.

### 2.2 Input Validation
- Every API request body validated with Zod schema.
- Every query parameter validated.
- File uploads: MIME type allowlist, max size (5 MB), magic-bytes check.
- Reject unsafe uploaded files (scan with ClamAV or equivalent if available).

### 2.3 SQL Injection Prevention
- All queries via Prisma client (parameterized).
- No raw SQL (`$queryRaw`/`$executeRaw`) unless absolutely necessary, and only with parameterized inputs.
- RLS policies as defense-in-depth.

### 2.4 XSS Prevention
- React escapes all interpolated values by default.
- Receipt generation: use server-rendered PDF (not HTML with `dangerouslySetInnerHTML`).
- No `dangerouslySetInnerHTML` anywhere in the codebase.
- CSP: `script-src 'self' 'unsafe-inline' 'unsafe-eval'` (required by Next.js; tighten to `'self'` only in production if possible).

### 2.5 CSRF Protection
- NextAuth.js built-in CSRF token.
- Origin/Referer check on all state-changing requests.
- `sameSite: 'lax'` cookie (upgrade to `sameSite: 'strict'` if feasible).

### 2.6 Authentication
- NextAuth.js or Supabase Auth.
- Password hashing: bcrypt (cost 12) or argon2.
- Email verification required before first login.
- Password reset flow with expiring tokens (15 min).
- Session: `secure: true`, `httpOnly: true`, `sameSite: 'lax'`, 24-hour expiry with refresh.
- Session revocation: `DELETE /api/sessions/{id}` (admin+).
- Failed-attempt lockout: 5 failed attempts → 15-min lockout.
- MFA: TOTP via authenticator app (optional, available for admin+ roles).

### 2.7 Authorization
- Server-side `requireRole()` on every mutating route.
- Roles: Owner, Administrator, Finance Manager, Reconciliation Operator, Viewer, Auditor.
- Permission checks: not just role rank, but explicit permission table (`Role × Permission`).
- Role stored in `Membership.role` (DB), not in `Session.role` (stale). Session refreshed on every request via membership lookup.

### 2.8 Multi-tenant Isolation
- Every query: `where: { organizationId: orgId }`.
- Database-level RLS on every tenant-owned table.
- Webhook org resolution: from `PaymentSource` by signature match, not from body.
- Import: verify all referenced IDs (`studentId`, `batchId`, etc.) belong to the same org.
- Test: one org cannot access another org's data (automated test in Phase 9).

### 2.9 Rate Limiting
- `@upstash/ratelimit` or Vercel Edge Middleware.
- Webhooks: 100 req/min per source.
- Login: 5 attempts per 15 min per IP.
- Message send: 100/min per org.
- Screenshot upload: 20/min per user.
- Import commit: 5/min per org.
- API (general): 1000 req/min per user.

### 2.10 Webhook Security
- Signature verification (HMAC SHA-256).
- Idempotency: unique constraint on `(organizationId, source, eventId)`.
- No hardcoded secret fallback — return 400 if no source configured.
- Org resolved from `PaymentSource` by matching signature, not from body.
- Raw payload stored in `WebhookEvent` (PII-redacted).

### 2.11 File Upload Security
- Max size: 5 MB.
- MIME allowlist: `image/png`, `image/jpeg`, `image/webp`.
- Magic-bytes check (not just Content-Type header).
- Stored in Supabase Storage (not `public/` directory).
- Served via signed URLs (not publicly accessible).
- Virus scan if available.

### 2.12 Audit Trail Security
- `AuditEvent` is append-only (no UPDATE/DELETE from application).
- `before`/`after` JSON redacted for PII (payer phones, UTRs masked).
- `ipAddress` captured from request headers.
- `correlationId` per request for tracing.
- `actorRole` read from `Membership.role` (not `Session.role`) to prevent stale/escalated roles.
- Audit log access: `auditor` role and above. `viewer` cannot read audit logs.

### 2.13 Cookie Security
- `secure: true` (HTTPS only).
- `httpOnly: true` (no JavaScript access).
- `sameSite: 'lax'` (CSRF protection).
- Short expiry (24 hours) with refresh token.
- Session rotation on privilege change (org switch, role change).

### 2.14 Least-Privilege Database Credentials
- Application uses a role with `SELECT, INSERT, UPDATE, DELETE` on application tables only.
- No `DROP`, `ALTER`, `TRUNCATE` privileges.
- Migrations use a separate role with DDL privileges, run by CI/CD only.
- RLS policies enforce tenant isolation even if the application role is compromised.

---

## 3. Security Risk Register (from audit, with remediation plan)

### CRITICAL (fix in Checkpoint 2)

| # | Risk | Remediation |
|---|------|-------------|
| C1 | Auto-provisioned demo session | Remove auto-provision. Return 401 → redirect to login. Delete demo-user fallback. |
| C2 | Role escalation via `/api/session` POST | Use `membership.role` from DB, not `body.role`. Strip `role` from request body. |
| C3 | Cashfree webhook secret fallback | Remove fallback. Return 400 if no source/secret configured. |
| C4 | Receipt HTML XSS | Switch to server-rendered PDF. HTML-escape all values if HTML is kept. |
| C5 | Webhook orgId from body | Resolve org from `PaymentSource` by signature match. |

### HIGH (fix in Checkpoint 2–3)

| # | Risk | Remediation |
|---|------|-------------|
| H1 | Session role staleness | Read role from `Membership` on every request. Refresh session on org switch. |
| H2 | No real authentication | Implement NextAuth.js + Supabase Adapter. Password hashing, email verification. |
| H3 | Float currency storage | Migrate to PostgreSQL `NUMERIC(12,2)`. |
| H4 | No transactions on financial mutations | Financial Transaction Service Layer with `db.$transaction`. |
| H5 | Screenshot upload no constraints | Size limit, MIME allowlist, magic-bytes, Supabase Storage. |
| H6 | Production ships with dev DB | Stop copying `db/custom.db`. Run migrations on deploy. |
| H7 | `ignoreBuildErrors: true` | Set to `false`. Fix all type errors. |

### MEDIUM (fix in Checkpoint 2–7)

| # | Risk | Remediation |
|---|------|-------------|
| M1 | No rate limiting | `@upstash/ratelimit` on sensitive endpoints. |
| M2 | No CSRF protection | NextAuth CSRF token + Origin check. |
| M3 | Cookie not `secure` | Add `secure: true`. |
| M4 | No input validation | Zod schemas on every route. |
| M5 | Webhook raw payload in audit log | PII redaction before storing. |
| M6 | Prisma query logging in prod | Disable `log: ['query']` in production. |
| M7 | Import doesn't verify cross-org IDs | Verify all referenced IDs belong to same org. |
| M8 | setTimeout message delivery | Real WhatsApp Cloud API via job queue. |

### LOW (fix in Checkpoint 7)

| # | Risk | Remediation |
|---|------|-------------|
| L1 | Role is free-text String | Use Prisma enum. |
| L2 | Receipt audit on every GET | Rate limit or cache. |
| L3 | No backup/restore tested | Document and test in Checkpoint 7. |
| L4 | Audit PII to read_only | Restrict audit access to auditor+. |
| L5 | lateFee not in closing formula | Add to formula in Checkpoint 3. |

---

## 4. Security Verification Checklist (for Checkpoint 7)

- [ ] No secrets in git (`git log --all -p | grep -i "secret\|password\|token"` returns nothing sensitive)
- [ ] `.env.example` exists with all required vars
- [ ] All API routes validate input with Zod
- [ ] All financial mutations wrapped in `db.$transaction`
- [ ] All webhooks verify signatures
- [ ] No hardcoded webhook secrets
- [ ] Receipt generated as PDF (no XSS)
- [ ] Session cookie has `secure: true`
- [ ] Rate limiting on webhooks, login, message send, upload, import
- [ ] File uploads constrained (size, MIME, magic-bytes)
- [ ] RLS policies active on all tenant tables
- [ ] Multi-tenant isolation test passes
- [ ] Permission test passes (viewer cannot allocate, operator cannot refund)
- [ ] Audit log is append-only
- [ ] No PII in logs (Pino redaction)
- [ ] `typescript.ignoreBuildErrors: false`
- [ ] No `dangerouslySetInnerHTML` in codebase
- [ ] Health endpoint returns 503 on DB failure
- [ ] Sentry configured for error tracking
