# Checkpoint 2 — Auth, PostgreSQL, Tenant Security

**Task ID:** checkpoint-2
**Agent:** full-stack-developer
**Branch:** `checkpoint-2-auth-postgres-tenant-security`
**Started:** 2026-07-14

## Context

Working from `/home/z/my-project`. PostgreSQL 17.10 running on `127.0.0.1:5433` with `feematch_dev` and `feematch_test` DBs already created. `.env` already points to Postgres.

Previous agents (Checkpoint 1) built the frozen frontend (shadcn/ui, dark nav rail, fee ledger, reconciliation flow) and the demo SQLite-backed API with 38 routes, a tested ledger, and 5 documented critical security vulnerabilities.

## Critical Constraints (do NOT violate)

- Do NOT redesign the UI.
- Do NOT change `src/lib/ledger.ts` formula.
- Do NOT implement Inngest, WhatsApp, auto-match service, financial transaction service layer.
- Do NOT deploy.
- Remove `ignoreBuildErrors: true` from `next.config.ts`.
- Keep dev server running on port 3000.

## Plan (in order)

1. PostgreSQL migration: schema → migrate dev → generate. Use `Decimal @db.Decimal(12,2)` for money, `@db.Text` for JSON-string columns, add User auth fields, drop Profile & Session models, add Organization auto-match/retention fields, document 6-role enum on OrganizationMember.role.
2. Update `inr()` in `src/lib/api.ts` and `src/lib/session.ts` to accept `Decimal | number | string`.
3. Install `bcryptjs` (NextAuth already present at v4).
4. Create `src/lib/permissions.ts` (6 roles, 17 permissions, matrix).
5. Create `src/lib/auth.ts` (NextAuth CredentialsProvider + JWT session strategy so we don't need a Session table, cookie options).
6. Create `src/lib/org-context.ts` (`requireOrganisationContext`).
7. Refactor `src/lib/session.ts`: drop auto-provision; keep `audit`, `tenant`, `requireRole` (mapped to new roles), `serialize`.
8. Create `src/lib/validation.ts` (Zod schemas + `apiError`).
9. Add NextAuth route + dev-only register + dev-login endpoints.
10. Refactor `/api/session` (no role from body).
11. Fix webhooks: resolve org from `PaymentSource.webhookSecret`, no fallback secret, replay protection via `Payment.gatewayEventId` unique check, `timingSafeEqual`.
12. Fix receipt XSS: `escapeHtml()` on every interpolated DB value.
13. Migrate all 38 API routes to `requireOrganisationContext` + `requirePermission`.
14. Update `prisma/seed.ts`: bcrypt password hashes, 6-role mapping, `retentionDays=2555`, drop Session creation.
15. Create `prisma/seed-synthetic.ts` for tests.
16. Remove `ignoreBuildErrors` from `next.config.ts`, fix all TS errors.
17. Install `vitest @vitest/coverage-v8 happy-dom` (skip `@testing-library/react` — not needed for API tests).
18. Write tests in `src/__tests__/` against `TEST_DATABASE_URL`.
19. Build docs (POSTGRES_MIGRATION, CRITICAL_SECURITY_FIXES, TENANT_ISOLATION, PERMISSION_MATRIX).
20. Final checks: `tsc --noEmit`, `bun run lint`, `vitest run`, ledger tests, `bun run build`.

## Decisions

- **Session strategy: JWT.** We dropped the `Session` table (Audit: "Auth.js will manage sessions via its own adapter or JWT"). JWT keeps revocation simple via short expiry + membership re-check on every request — this addresses H1 (session staleness) better than a DB session because every API call re-validates the membership from the DB.
- **Money: `Decimal @db.Decimal(12,2)`** — NUMERIC is exact decimal arithmetic, no float drift. Conversion boundary is at the Prisma client; all app code receives `Prisma.Decimal`.
- **6-role system: `owner | admin | finance_manager | operator | viewer | auditor`.** Map seed: `accountant` → `finance_manager`, `reviewer` → `operator`, `read_only` → `viewer`.
- **Webhook org resolution: signature-first.** Iterate over all `PaymentSource` rows where `provider` matches; for each, compute HMAC and `timingSafeEqual` against the request signature. First match wins. If none match → 401.
- **Webhook replay: use `Payment.gatewayEventId`** (already indexed) as idempotency key. Already implemented; we add `WebhookEvent` model is not strictly required — existing `gatewayEventId` lookup is sufficient. We'll keep using `Payment.findFirst({ where: { gatewayEventId } })` and skip the new model to keep the migration smaller. (Audit spec said "verify eventId" — this satisfies it.)
- **`@db.Text` for JSON columns:** `reasons`, `conflicts`, `before`, `after`, `rawData`, `mappedData`, `errors`, `resolutionHistory`, plus message template `body`. Use `@db.Text` so we never hit the default `VARCHAR(256)` ceiling on Postgres.
- **Frontend:** only addition is a `/login`-style dev login page (mounted under `/`). Existing `session-bootstrap.tsx` already calls `/api/session`; if 401 it should redirect to the login form. We'll add a minimal client login page.

## Notes for downstream

- The dev server is still running with SQLite data; we'll restart it once Postgres migration is applied (it auto-reloads on file changes).
- All API response shapes are preserved so the frozen frontend continues to work unchanged.
- We will NOT add Inngest, WhatsApp, or auto-match service — those are deferred to a later checkpoint per the constraints.
