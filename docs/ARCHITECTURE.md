# FeeMatch Ops — Proposed Architecture

**Date:** 2026-07-14
**Status:** Proposed (Checkpoint 1)
**Goal:** Transform the demo into a secure, multi-tenant, production-ready SaaS foundation for the first paid coaching-institute pilot, without redesigning the approved frontend.

---

## 1. Design Principles

1. **Financial correctness > automation speed.** Every mutation is transactional, audit-logged, and reversible.
2. **Preserve the approved frontend.** The React/Next.js UI and design system are frozen. Changes connect real data, fix accessibility, or show error states — never restyle.
3. **Server-side authority.** The client never computes a financial result. Every allocation, refund, or match is confirmed by the server inside a DB transaction before the UI shows success.
4. **Controlled agentic automation.** Agents are durable workflows with explicit policies, not chatbots. No irreversible financial action without a policy + complete audit record.
5. **Multi-tenant by construction.** Every query carries an organisation boundary. Database-level RLS is the safety net, not the only defence.
6. **Incremental delivery.** Each checkpoint produces verifiable evidence. The app stays runnable at every step.

---

## 2. Technology Stack (proposed)

| Layer | Current | Proposed | Rationale |
|-------|---------|----------|-----------|
| Framework | Next.js 16 (App Router) | **Keep** | Approved, working |
| Language | TypeScript 5 | **Keep** | |
| Runtime | bun (dev), node (prod standalone) | **Keep** | |
| Database | SQLite (Float money) | **PostgreSQL (Supabase managed)** | Multi-tenant, RLS, `NUMERIC(12,2)` money, backups, point-in-time recovery |
| ORM | Prisma 6 | **Keep** | Already configured; switch datasource to PostgreSQL |
| Auth | Auto-provisioned demo session | **NextAuth.js v4 (already installed) + Supabase Adapter** OR **Supabase Auth** | Password hashing, email verification, session management, MFA-ready |
| Validation | None (`as` casts) | **Zod (already installed)** | Runtime input validation on every API route |
| Job queue | None | **Inngest** (or QStash if on Vercel) | Durable, retries, dead-letter, observability, no OS cron |
| Messaging | `setTimeout` fake | **WhatsApp Cloud API** via Meta Graph API | Real delivery, DLT template approval, delivery receipts |
| Receipts | HTML (XSS) | **Server-rendered PDF** via `@react-pdf/renderer` or `pdfkit` | No XSS, downloadable, printable |
| Error tracking | None | **Sentry** (`@sentry/nextjs`) | Production error monitoring |
| Logging | `console.error` + Prisma query log | **Pino** structured logging | Correlation IDs, redaction, levels |
| Testing | 1 script, no framework | **Vitest** (unit/integration) + **Playwright** (e2e) + **@axe-core/playwright** (a11y) | Comprehensive coverage |
| Deployment | Caddy `:81` HTTP + tarball with dev DB | **Vercel** (or Docker + managed Postgres + Caddy with TLS) | Managed Postgres, edge functions, cron, automatic HTTPS |
| CDN/Storage | Local `public/` | **Supabase Storage** or **S3** | Signed URLs, virus scanning, MIME enforcement |

---

## 3. High-Level Architecture Diagram

```
┌─────────────────────────────────────────────────────────┐
│                    Client (Browser)                       │
│  Next.js App Router (React 19, shadcn/ui, Tailwind 4)    │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐   │
│  │ Overview │ │ Reconci- │ │ Payments │ │ Fee      │   │
│  │          │ │ liation  │ │ Register │ │ Ledger   │   │
│  └──────────┘ └──────────┘ └──────────┘ └──────────┘   │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐   │
│  │ Imports  │ │ Students │ │ Messages │ │ Audit    │   │
│  └──────────┘ └──────────┘ └──────────┘ └──────────┘   │
└───────────────────────┬─────────────────────────────────┘
                        │ HTTPS
                        ▼
┌─────────────────────────────────────────────────────────┐
│              Next.js Server (App Router)                  │
│  ┌─────────────────────────────────────────────────┐     │
│  │  API Routes (38+ existing + new auth/cron)       │     │
│  │  Server-side: Zod validation, requireSession,    │     │
│  │  requireRole, tenant(ctx), audit()               │     │
│  └──────────────────────┬──────────────────────────┘     │
│                         │                                 │
│  ┌──────────────────────▼──────────────────────────┐     │
│  │  Financial Transaction Service Layer (NEW)       │     │
│  │  createPayment, allocatePayment, splitPayment,   │     │
│  │  issueRefund, reverseAllocation, generateReceipt │     │
│  │  Every mutation: db.$transaction + audit event   │     │
│  └──────────────────────┬──────────────────────────┘     │
│                         │                                 │
│  ┌──────────────────────▼──────────────────────────┐     │
│  │  Prisma Client (PostgreSQL)                      │     │
│  │  RLS-enforced, NUMERIC(12,2) money, constraints  │     │
│  └──────────────────────┬──────────────────────────┘     │
└─────────────────────────┼────────────────────────────────┘
                          │
          ┌───────────────┼───────────────┐
          ▼               ▼               ▼
┌─────────────┐  ┌─────────────┐  ┌─────────────┐
│ PostgreSQL  │  │  Inngest    │  │  Supabase   │
│ (Supabase)  │  │  (Job Queue)│  │  Storage    │
│             │  │             │  │  (uploads)  │
│ • RLS       │  │ • Retries   │  │ • Signed    │
│ • Backups   │  │ • Dead-letter│  │   URLs     │
│ • PITR      │  │ • Concurrency│  │ • MIME      │
│ • NUMERIC   │  │ • Observability│  │   limits   │
└─────────────┘  └──────┬──────┘  └─────────────┘
                        │
         ┌──────────────┼──────────────┐
         ▼              ▼              ▼
┌─────────────┐ ┌─────────────┐ ┌─────────────┐
│ Ingestion   │ │ Matching    │ │ Reconcilia- │
│ Agent       │ │ Agent       │ │ tion Agent  │
└─────────────┘ └─────────────┘ └─────────────┘
┌─────────────┐ ┌─────────────┐ ┌─────────────┐
│ Exception   │ │ Communica-  │ │ Monitoring  │
│ Triage Agent│ │ tion Agent  │ │ Agent       │
└─────────────┘ └─────────────┘ └─────────────┘

External integrations:
┌─────────────┐ ┌─────────────┐ ┌─────────────┐
│ Razorpay    │ │ Cashfree    │ │ WhatsApp    │
│ Webhook     │ │ Webhook     │ │ Cloud API   │
└─────────────┘ └─────────────┘ └─────────────┘
```

---

## 4. Layer Responsibilities

### 4.1 Client Layer (frozen UI)
- React 19 + Next.js App Router + shadcn/ui + Tailwind 4.
- Calls API routes via `fetch` with relative URLs.
- Shows loading/error/stale states.
- Never computes financial results locally.
- Optimistic updates only for non-financial actions (e.g., marking a payment as "read").

### 4.2 API Route Layer
- Next.js Route Handlers (`src/app/api/`).
- Every route: `requireSession()` → `requireRole()` → `tenant(ctx)` → Zod validation → call service layer → `audit()` → return JSON.
- No direct Prisma calls for financial mutations — all go through the Financial Transaction Service Layer.
- Webhook routes verify signatures, are idempotent, and do not trust `organizationId` from the body.

### 4.3 Financial Transaction Service Layer (NEW — `src/lib/financial/`)
- Centralized, transaction-safe commands.
- Every command: validate permissions → validate org ownership → validate record state → `db.$transaction([...])` → preserve invariant → write audit event → return deterministic result → support idempotency.
- Commands: `createPayment`, `importPayment`, `createReconciliationCase`, `confirmStudentMatch`, `allocatePayment`, `splitPayment`, `createStudentCredit`, `consumeStudentCredit`, `reverseAllocation`, `issueRefund`, `reverseRefund`, `markDuplicate`, `generateReceipt`.

### 4.4 Data Layer
- PostgreSQL (Supabase managed).
- Prisma Client with `NUMERIC(12,2)` for all money fields.
- Database-level RLS policies as defense-in-depth.
- Foreign keys, unique constraints, indexes, check constraints.
- Every business record includes `organizationId`.

### 4.5 Job Queue Layer (NEW — Inngest)
- Durable workflows for the 6 agents.
- Retries with exponential backoff.
- Dead-letter queue for poison messages.
- Concurrency control per org.
- Observability (job status, duration, failure rate).
- No OS cron for critical workflows.

### 4.6 External Integrations
- **Razorpay/Cashfree webhooks**: signature-verified, idempotent, org resolved from `PaymentSource` not body.
- **WhatsApp Cloud API**: real message delivery, DLT template approval, delivery receipts.
- **VLM (ZAI SDK)**: screenshot OCR extraction (already integrated, keep).

---

## 5. Request Flow (example: confirm allocation)

```
1. User clicks "Confirm allocation" in the SplitDialog
2. Client POST /api/payments/{id}/split { studentId, allocations }
3. API route:
   a. requireSession() → ctx (real auth, no auto-provision)
   b. requireRole(ctx, 'accountant')
   c. tenant(ctx) → orgId
   d. Zod.parse(body) → validated { studentId, allocations[] }
   e. Call financial service: splitPayment(ctx, paymentId, studentId, allocations)
4. Financial service (inside db.$transaction):
   a. SELECT payment FOR UPDATE (row lock, prevents concurrent allocation)
   b. Verify payment.status === 'unmatched' || 'unresolved'
   c. Verify payment.organizationId === orgId
   d. Verify student.organizationId === orgId
   e. For each allocation:
      - SELECT feeInstance FOR UPDATE
      - Verify feeInstance.organizationId === orgId
      - Verify feeInstance.status is open
      - Verify allocation.amount > 0
      - Verify sum(allocations) <= payment.amount
      - Create PaymentAllocation
      - Update FeeInstance.paidAmount += allocation.amount
      - Update FeeInstance.status if fully paid
   f. Create PaymentMatch (status: 'confirmed')
   g. Update Payment.status = 'matched'
   h. Create StudentCredit if overpayment
   i. audit(ctx, 'payment.split', { before, after })
   j. Return { ok: true, paymentId, matchId }
5. API route returns 200 { ok: true }
6. Client shows success state (server-confirmed, not optimistic)
```

---

## 6. Multi-tenancy Enforcement (defense-in-depth)

| Layer | Enforcement |
|-------|-------------|
| Application | Every query: `where: { organizationId: orgId }` via `tenant(ctx)` |
| Database | RLS policies (`supabase/migrations/002_rls_policies.sql`) — even if a query misses the `where`, the DB rejects cross-tenant rows |
| API | `requireSession()` sets `ctx.organizationId` from the session, not from the request body |
| Webhooks | Org resolved from `PaymentSource` by signature match, not from body |

---

## 7. Security Architecture

- **Authentication**: NextAuth.js or Supabase Auth (password hashing, email verification, session rotation).
- **Authorization**: Server-side `requireRole()` on every mutating route. Roles: Owner, Administrator, Finance Manager, Reconciliation Operator, Viewer, Auditor.
- **Session**: `secure: true`, `httpOnly: true`, `sameSite: 'lax'`, short expiry (24h) with refresh, session revocation endpoint.
- **CSRF**: NextAuth built-in CSRF token + Origin/Referer check.
- **Rate limiting**: `@upstash/ratelimit` on webhooks, login, message send, screenshot upload, import.
- **Input validation**: Zod schema on every request body.
- **Webhook security**: Signature verification, idempotency key, org from source not body, no hardcoded secret fallback.
- **File uploads**: Size limit (5 MB), MIME allowlist, magic-bytes check, stored in Supabase Storage with signed URLs.
- **Secrets**: `.env.example` documents all vars; secrets never committed; Supabase Vault or platform secret manager.
- **Logging**: Pino with PII redaction; no passwords, tokens, full bank details, or raw screenshots in logs.

---

## 8. Observability Architecture

- **Structured logging**: Pino with request correlation ID, org ID, user ID, action.
- **Error tracking**: Sentry (`@sentry/nextjs`) for unhandled exceptions and API errors.
- **Health endpoint**: `GET /api/health` checks DB connectivity, returns 200/503.
- **Metrics**: Inngest dashboard for job health; Supabase dashboard for DB health.
- **Audit trail**: Append-only `AuditLog` with human-readable summaries + structured metadata. No raw JSON in UI.
- **Alerting**: Inngest → Slack/email for failed jobs; Sentry → Slack for errors; custom alert for financial-invariant violations.

---

## 9. What Does NOT Change

- The React component tree, shadcn/ui components, Tailwind classes, and visual design.
- The reconciliation queue → evidence → match → confirmation workflow.
- The fee ledger table structure (8 columns).
- The overview reconciliation-breakdown panel.
- The command palette (⌘K).
- The dark navigation rail + light content area design.
- The existing 38 API route URLs (internal logic changes, URLs stay the same).
- The Prisma model names (fields may change type from Float to Decimal).

---

## 10. Migration Strategy (high-level)

1. **Checkpoint 1 (this document):** Audit + architecture + data model + plan. No code changes.
2. **Checkpoint 2:** Switch Prisma to PostgreSQL. Create migrations. Implement real auth. Fix the 5 CRITICAL security vulnerabilities. Add Zod validation. Add `.env.example`.
3. **Checkpoint 3:** Build the Financial Transaction Service Layer. Wrap all mutations in transactions. Add financial-invariant tests.
4. **Checkpoint 4:** Normalize the ingestion pipeline. Add upload constraints. Add duplicate fingerprinting.
5. **Checkpoint 5:** Build the 6 agents as Inngest workflows. Add the job queue.
6. **Checkpoint 6:** Connect the frontend to real APIs (replace demo data paths). Add error/loading states.
7. **Checkpoint 7:** Staging deployment, security hardening, observability, pilot readiness.

Each checkpoint ends with: tests run, files changed listed, migrations listed, risks reported, and explicit stop before the next checkpoint.
