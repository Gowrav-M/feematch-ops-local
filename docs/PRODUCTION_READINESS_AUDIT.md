# FeeMatch Ops — Production Readiness Audit

**Date:** 2026-07-14
**Audit method:** Direct inspection of every source file, configuration, and seed data.
**Overall verdict:** **NOT PRODUCTION READY.** The application is a functional demo with a correct ledger formula, good audit-log coverage, and a working reconciliation UI — but it has 5 critical security vulnerabilities, no real authentication, no background jobs, no tests beyond the ledger formula, Float currency storage, and ships production builds with the dev database file. The project's own `docs/pilot/OPERATIONS_RUNBOOK.md` explicitly states "NO-GO for public launch."

This audit establishes the baseline for the Production Foundation V1 effort. Every finding below is traceable to a specific file and line.

---

## Classification Key

| Label | Meaning |
|-------|---------|
| **Production ready** | Implemented, secure, and operational. |
| **Partially implemented** | Exists but incomplete or missing edge cases. |
| **Demo only** | Works for the demo but hardcoded, fake, or not production-capable. |
| **Missing** | Not present in source. |
| **Security risk** | Has a known vulnerability. |
| **Financial correctness risk** | Could cause incorrect money calculations. |
| **Operational risk** | Could cause production outages or data loss. |

---

## 1. Framework and Runtime — Partially implemented

| Item | Value |
|------|-------|
| Framework | Next.js `^16.1.1` (App Router) |
| React | `^19.0.0` |
| TypeScript | `^5` |
| Runtime | `bun` |
| ORM | Prisma `^6.11.1` |
| Installed but unused | `next-auth ^4.24.11` (no config, no imports), `zod ^4.0.2` (no imports) |

**Risks:**
- `next.config.ts` sets `typescript.ignoreBuildErrors: true` — type errors silently ship to production.
- `reactStrictMode: false`.
- No Dockerfile. Build script (`.zscripts/build.sh`) packages `db/custom.db` into the production tarball.
- `Caddyfile` serves plain HTTP on `:81` — no TLS, no ACME.
- CSP allows `'unsafe-inline'` and `'unsafe-eval'` for script-src (required by Next.js but weakens XSS protection).

---

## 2. Database and ORM — Demo only (SQLite + Float)

**Active datasource:** `sqlite` at `file:/home/z/my-project/db/custom.db`
**Production SQL:** `supabase/migrations/001_initial_schema.sql` + `002_rls_policies.sql` exist (PostgreSQL with `NUMERIC(12,2)` money and RLS) **but are not used** — Prisma points at SQLite.

**29 models** in `prisma/schema.prisma`. Every tenant-owned table correctly carries `organizationId` with `@@index([organizationId])` and cascade delete on `Organization`.

**Financial correctness risks:**
- All money fields are `Float` in the active SQLite schema (`FeeInstance.amount`, `paidAmount`, `discount`, `scholarship`, `waiver`, `lateFee`, `refundAmount`; `Payment.amount`; `PaymentAllocation.amount`; `BankTransaction.amount`). Float arithmetic on currency is unsafe — rounding errors accumulate.
- **No `db.$transaction([...])`** on any financial mutation. Verified in `payments/[id]/match`, `payments/[id]/split`, `payments/[id]/undo-match`, `payments/batch-confirm`, `imports` commit. A crash mid-write leaves inconsistent state (e.g., payment marked matched but allocation not written).
- `BankTransaction.reconciled` field exists but is **never set to `true`** anywhere.
- `FeeInstance.lateFee` is editable but **not included** in the ledger closing formula (`src/lib/ledger.ts`) — late fees are tracked but never added to the outstanding balance.
- `Exception.resolutionHistory` JSON field declared but **never written**.
- `Profile` model declared but **never referenced** by any route or seed.

**Good:** No raw SQL (`$queryRaw`/`$executeRaw`) used anywhere — all queries via Prisma client (no SQL injection via raw queries).

---

## 3. API Routes — Production ready (38 routes, all tenant-scoped)

All 38 routes exist and are implemented. Every tenant route extracts `organizationId` via `tenant(ctx)` and filters with `where: { organizationId: orgId }`. Webhooks are the only unauthenticated routes (see §18 for webhook vulnerabilities).

**Full route list:** `/api`, `/api/session` (GET/POST), `/api/onboarding` (GET/POST), `/api/overview`, `/api/analytics`, `/api/search`, `/api/notifications`, `/api/audit`, `/api/settings` (GET/PATCH), `/api/students` (GET/POST), `/api/students/[id]` (GET/PATCH), `/api/students/[id]/aliases` (POST), `/api/fee-plans` (GET/POST), `/api/fee-instances` (GET/POST), `/api/fee-instances/[id]` (PATCH), `/api/payments` (GET), `/api/payments/bulk` (POST), `/api/payments/batch-confirm` (GET/POST), `/api/payments/[id]` (GET), `/api/payments/[id]/timeline` (GET), `/api/payments/[id]/match` (POST), `/api/payments/[id]/split` (POST), `/api/payments/[id]/undo-match` (POST), `/api/payments/[id]/action` (POST), `/api/imports` (GET/POST), `/api/imports/[id]` (GET/DELETE), `/api/screenshots` (GET/POST), `/api/screenshots/[id]` (GET), `/api/exceptions` (GET), `/api/exceptions/[id]` (PATCH), `/api/exceptions/[id]/comments` (POST), `/api/messages/templates` (GET/POST), `/api/messages/send` (POST), `/api/messages/logs` (GET), `/api/receipts/[id]` (GET), `/api/reports/[type]` (GET), `/api/webhooks/razorpay` (POST), `/api/webhooks/cashfree` (POST).

---

## 4. Authentication and Authorization — Security risk (5 CRITICAL + HIGH issues)

**What exists:**
- `src/lib/session.ts` — `getSession()` reads `fm_session` cookie → `Session` table → checks `expiresAt` + `active`. Returns `SessionContext`.
- `requireSession()` — if no cookie, **auto-provisions a demo session** as `owner@demo.feematch.in` on `org_demo_brightminds` with role `owner`, 30-day cookie. Throws if demo data missing.
- `requireRole(ctx, min)` — checks `ROLE_RANK[ctx.role] >= ROLE_RANK[min]`. Roles: `read_only < reviewer < accountant < admin < owner`.
- `audit()` writes `AuditLog` rows.
- Cookie: `httpOnly: true`, `sameSite: 'lax'`, `maxAge: 30d`. **No `secure: true`.**

**Critical vulnerabilities (see §18 for details):**
1. Auto-provisioned demo session with owner role — any anonymous visitor gets full owner access.
2. Role escalation via `/api/session` POST — `body.role` used directly, not validated against `membership.role`.
3. Session role is stale for 30 days — membership revocation doesn't invalidate sessions.
4. No real authentication — no login endpoint, no password hashing, no email verification. `next-auth` installed but never used.
5. Cookie not marked `secure: true`.

---

## 5. Multi-tenancy — Partially implemented (application-level only)

- Every tenant-owned model has `organizationId` + `@@index`.
- Every API route filters `where: { organizationId: orgId }`.
- `supabase/migrations/002_rls_policies.sql` defines DB-level RLS but **not active** (SQLite has no RLS).
- **No defense-in-depth**: a single missing `where` clause would leak cross-tenant data, and there's no DB-level guardrail.
- Tenant switching via `/api/session` POST checks membership (good — but role escalation breaks this).

---

## 6. Demo-Data Dependencies — Demo only (hard dependency)

- `prisma/seed.ts` creates: `org_demo_brightminds`, `owner@demo.feematch.in`, `demo_student_0..29`, 3 fee plans, 4 payment sources (one with `webhookSecret: 'demo_wh_secret_replace_in_prod'`), 9 message templates.
- **Hardcoded IDs in source code** (not just seed): `src/lib/session.ts:66-67` and `src/app/api/session/route.ts:19-21` reference `owner@demo.feematch.in` and `org_demo_brightminds`.
- **The application cannot boot without the demo data** — `requireSession()` throws `"demo data not seeded"`.
- `.zscripts/build.sh:56-66` copies `db/custom.db` (with all demo data) into the production tarball.

---

## 7. Environment Variables — Missing (no `.env.example`)

- `.env` contains only `DATABASE_URL=file:/home/z/my-project/db/custom.db`.
- **No `.env.example`** exists.
- Only `process.env.NODE_ENV` and `process.env.DATABASE_URL` are read by the application.
- Missing env vars production would need: `RAZORPAY_WEBHOOK_SECRET`, `CASHFREE_WEBHOOK_SECRET`, `WHATSAPP_API_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `SENTRY_DSN`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL`, Supabase URL/keys, `CRON_SECRET`.

---

## 8. Background Jobs — Missing

- `mini-services/` directory exists but is empty.
- No cron endpoints (`/api/cron/*`).
- No job queue library (no BullMQ, Temporal, Inngest, QStash, node-schedule).
- Message "delivery" uses `setTimeout(async () => { ... }, 500)` in-process — unreliable, no retry, killed on process exit.
- The runbook documents 5 required jobs (overdue checks, reminder queue, daily summary, webhook retry, retention cleanup) — **all marked "Not implemented"**.
- `FeeInstance.status` never auto-transitions from `due` to `overdue`.

---

## 9. Import Pipeline — Partially implemented

- Two-phase import: `preview` (validate rows, create `Import` + `ImportRow`) and `commit` (write rows to tenant tables).
- `DELETE /api/imports/[id]` rolls back unmatched payments (conservative — matched payments preserved).
- Frontend wizard: CSV upload/paste, column mapping with auto-match, preview grid, validation, commit, rollback.
- **Risks:**
  - No `db.$transaction` on commit — partial writes on crash.
  - No file size limit, no MIME validation, no magic-bytes check on upload.
  - No row count cap on `body.rows` — could OOM.
  - `studentId` / `batchId` / `branchId` / `feePlanId` from rows are not verified to belong to the same org.
  - `ensureBankImport` has a race condition on concurrent commits.
  - XLSX listed in `accept=` but not actually parsed (silently fails).

---

## 10. Reconciliation/Matching Engine — Partially implemented

- `src/lib/matching.ts` — deterministic, rule-based, no ML. 10 weighted rules (UTR match +45, phone +30, amount match +20, name similarity +12/+18, etc.).
- Score capped at 99. `requiresReview = score < 70 || conflicts.length > 0 || !utr || type === 'cash'`.
- Returns top 6 candidates. `persistSuggestions()` is idempotent (supersedes old).
- **Batch auto-confirm** is conservative: threshold 80–99, skips `requiresReview`, checks duplicate UTRs, requires accountant role, audit-logged.
- **Risks:**
  - N+1 queries: `generateCandidates` runs one `db.payment.findFirst` per student (500+ queries per call). Called on every `GET /api/payments/[id]` and on `batch-confirm`.
  - 500-student cap (`take: 500`) — candidates beyond 500 are invisible.
  - `openBalance` calculation duplicates the ledger formula inline (doesn't use `computeLedgerRow`) — will diverge if ledger formula changes.
  - `lateFee` and `refundAmount` ignored in open-balance calculation.
  - No tests for the matching engine.

---

## 11. Ledger Calculation — Production ready (formula correct; storage not)

- `src/lib/ledger.ts` — correct, well-documented, tested.
- **Formula:** `closing = opening + charge - discount - waiver - allocation + refund` (credit is informational only, not subtracted twice).
- Convention: positive = outstanding, negative = credit, zero = settled. Never silently converts negative to zero.
- `computeOpeningBalances()` chains closing → opening per student chronologically.
- `scripts/test-ledger.ts` — 9 test cases (Cases A–G + regression). **The only test file in the codebase.**
- **Risks:**
  - `Float` storage — rounding errors accumulate.
  - `lateFee` excluded from closing formula.
  - Matching engine duplicates the formula inline.

---

## 12. Audit Logging — Partially implemented

- `AuditLog` model: `organizationId`, `actorId`, `actorName`, `actorRole`, `action`, `entityType`, `entityId`, `before` (JSON), `after` (JSON), `ipAddress`, `createdAt`.
- `audit()` helper — append-only `db.auditLog.create()`. Called from: imports, screenshots, students, fee-instances, settings, exceptions, onboarding, payments (match/split/undo/action/bulk/batch-confirm), messages, receipts.
- **Risks:**
  - `ipAddress` always `null` — no caller passes a real IP.
  - `actorRole` comes from the session (which can be escalated per §4) — audit logs cannot be trusted to reflect the user's true authorization level.
  - `before`/`after` JSON can contain PII (payer names, phones, UTRs) — returned verbatim by `GET /api/audit` to any authenticated user including `read_only`.
  - Webhooks write `AuditLog` directly with `actorId: null` (acceptable, but should be labeled "system").
  - No retention/archival job.
  - `GET /api/receipts/[id]` writes to audit log on every request — no rate limit (audit log poisoning).

---

## 13. Message Delivery — Demo only

- `POST /api/messages/send` — consent-gated (blocks if `Consent.status` is `denied`/`opted_out`), template rendering with `{{variable}}` substitution.
- Creates `MessageLog` with `deliveryState: 'queued'`, then `setTimeout(async () => { ... }, 500)` simulates `queued → sent → delivered`.
- **No actual WhatsApp API call.** No Meta Cloud API integration. No SMS fallback.
- `MessageTemplate.approved` field exists but **no approval workflow** — templates auto-approved on creation.
- Bulk `send_reminder` creates `queued` messages that **never transition** (no `setTimeout` in the bulk path).
- **Risks:** Messages marked "delivered" were never sent. No DLT template approval. No cost tracking. No opt-out reply handling.

---

## 14. Receipt Generation — Demo only + Security risk (XSS)

- `GET /api/receipts/[id]` returns **HTML** (not PDF). User must manually print to PDF.
- **CRITICAL XSS**: All database values (`payment.payerName`, `student.name`, `primaryContact.name`, `org.name`, `feeInstance.description`) are interpolated into HTML **without escaping**. Attacker-controllable values (via imports, manual entry, webhooks) execute as scripts in the receipt page, which is same-origin with the session cookie.
- Receipt number: `RCPT-${payment.id.slice(-8).toUpperCase()}` — collisions possible.
- No digital signature, no QR code, no watermark.
- `receipt.generate` audit log fires on every GET — no rate limit.

---

## 15. Deployment Configuration — Partially implemented

- `Caddyfile`: `:81` HTTP, reverse proxy to `localhost:3000`. No TLS, no ACME.
- `next.config.ts`: `output: "standalone"`.
- `.zscripts/build.sh`: copies `db/custom.db` into production tarball + runs `db:push`.
- `.zscripts/start.sh`: starts `server.js` with `DATABASE_URL=file:/app/db/custom.db`.
- **No Dockerfile, no CI/CD, no migration scripts, no smoke tests.**
- CSP references `*.supabase.co` but Supabase is not used.

---

## 16. Tests — Missing

- **Only one test file**: `scripts/test-ledger.ts` (9 cases, run manually via `npx tsx`).
- **No test framework**: no Jest, Vitest, `@testing-library/*`, `playwright.config.ts`.
- **No `test` script** in `package.json`.
- No `__tests__/` directories, no `*.test.ts` / `*.spec.ts` files in `src/`.
- Matching engine, session/auth, import pipeline, webhook verification — **zero test coverage**.

---

## 17. Observability — Missing

- No structured logging library (no Pino, Winston, Bunyan).
- Only `console.error` calls in 3 places.
- No error tracking (no Sentry, Datadog, Rollbar).
- No OpenTelemetry.
- No metrics (no Prometheus, StatsD).
- No health endpoint (`/api` returns `{ message: "Hello, world!" }` — doesn't check DB).
- No correlation IDs (runbook mentions them but not implemented).
- `Prisma log: ['query']` logs every SQL query to stdout in all environments — noisy, may log PII.

---

## 18. Security Risks (ranked by severity)

### CRITICAL (5)

| # | Vulnerability | Location | Impact |
|---|--------------|----------|--------|
| C1 | Auto-provisioned demo session with owner role | `src/lib/session.ts:61-84`, `src/app/api/session/route.ts:18-33` | Any anonymous visitor gets full owner access to the demo org |
| C2 | Role escalation via `/api/session` POST | `src/app/api/session/route.ts:80-98` — `body.role` used directly, not validated against `membership.role` | Any user with any membership can escalate to `owner` |
| C3 | Cashfree webhook secret fallback to hardcoded demo string | `src/app/api/webhooks/cashfree/route.ts:24` — `'demo_wh_secret_replace_in_prod'` | Attacker can forge Cashfree webhooks and inject arbitrary payments |
| C4 | Receipt HTML XSS | `src/app/api/receipts/[id]/route.ts:55-171` — unescaped DB values in HTML | Session hijacking via payer name containing `<script>` |
| C5 | Webhook `organizationId` taken from request body | `src/app/api/webhooks/razorpay/route.ts:29`, `cashfree/route.ts:19` | Attacker chooses target org for forged payments |

### HIGH (7)

| # | Vulnerability | Location | Impact |
|---|--------------|----------|--------|
| H1 | Session role staleness (30 days) | `src/lib/session.ts:32-55` | Revoked users retain access for up to 30 days |
| H2 | No real authentication | No login endpoint, no password hashing, `next-auth` unused | Identity cannot be verified |
| H3 | Float currency storage | All money fields in SQLite schema | Rounding errors accumulate in financial calculations |
| H4 | No transactions on financial mutations | `payments/[id]/match`, `split`, `undo-match`, `batch-confirm`, `imports` commit | Crash mid-write leaves inconsistent financial state |
| H5 | Screenshot upload has no constraints | `src/app/api/screenshots/route.ts:22-80` | Disk exhaustion, malicious file hosting, CSP bypass |
| H6 | Production ships with dev SQLite database | `.zscripts/build.sh:56-66` | Demo data + known demo credentials in every deployment |
| H7 | `typescript.ignoreBuildErrors: true` | `next.config.ts:6` | Type errors silently ship to production |

### MEDIUM (8)

| # | Vulnerability | Impact |
|---|--------------|--------|
| M1 | No rate limiting on any endpoint | DoS, brute-force, webhook flooding |
| M2 | No CSRF protection (beyond `sameSite: 'lax'`) | Potential CSRF on state-changing endpoints |
| M3 | Session cookie not marked `secure: true` | Cookie interception on non-HTTPS links |
| M4 | No input validation (`zod` installed but never used) | Type confusion bugs, unexpected runtime errors |
| M5 | Webhook raw payload written to audit log | PII accumulation in audit logs |
| M6 | Prisma `log: ['query']` in production | Log volume, PII exposure in logs |
| M7 | Import commit doesn't verify referenced IDs belong to same org | Cross-tenant fee instance creation |
| M8 | `setTimeout`-based message delivery | Messages appear sent but aren't |

### LOW (5)

| # | Vulnerability | Impact |
|---|--------------|--------|
| L1 | `OrganizationMember.role` is free-text `String`, not enum | Invalid roles could bypass `ROLE_RANK` checks |
| L2 | `/api/receipts/[id]` writes audit log on every GET | Audit log flooding |
| L3 | No backup/restore tested | Data loss risk |
| L4 | Audit log PII returned verbatim to `read_only` users | PII exposure |
| L5 | `lateFee` excluded from ledger closing formula | Outstanding balance understated when late fees apply |

---

## Additional Observations

- `examples/websocket/` exists but not integrated.
- `Subscription` and `UsageRecord` models exist but no route enforces subscription limits.
- `BankTransaction.reconciled` never set to `true`.
- `PaymentSource.webhookSecret` stored in plaintext.
- `Exception.resolutionHistory` never written.
- `FeeInstance.lateFee` editable but not in closing formula.
- Matching engine's `openTotal` ignores `lateFee` and `refundAmount`.
- `/api/overview` `overdueAmount` ignores `lateFee`.

---

## Summary Table

| # | Area | Status |
|---|------|--------|
| 1 | Framework and Runtime | Partially implemented |
| 2 | Database and ORM | Demo only (SQLite + Float) |
| 3 | API Routes | Production ready (38 routes, tenant-scoped) |
| 4 | Authentication and Authorization | Security risk (5 CRITICAL) |
| 5 | Multi-tenancy | Partially implemented (app-level only) |
| 6 | Demo-Data Dependencies | Demo only (hardcoded IDs in source) |
| 7 | Environment Variables | Missing (no `.env.example`) |
| 8 | Background Jobs | Missing |
| 9 | Import Pipeline | Partially implemented (no transactions) |
| 10 | Reconciliation/Matching Engine | Partially implemented (N+1, no tests) |
| 11 | Ledger Calculation | Production ready (formula correct; Float storage is risk) |
| 12 | Audit Logging | Partially implemented (good coverage; PII in logs) |
| 13 | Message Delivery | Demo only (never actually sends) |
| 14 | Receipt Generation | Demo only + Security risk (XSS) |
| 15 | Deployment Configuration | Partially implemented (ships dev DB) |
| 16 | Tests | Missing (one ledger test, no framework) |
| 17 | Observability | Missing |
| 18 | Security Risks | 5 CRITICAL, 7 HIGH, 8 MEDIUM, 5 LOW |
