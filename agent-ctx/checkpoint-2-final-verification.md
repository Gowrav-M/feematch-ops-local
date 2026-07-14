# Checkpoint 2 — Final Verification Report

**Task ID:** checkpoint-2-final
**Agent:** code (Z.ai Code CLI)
**Branch:** `checkpoint-2-auth-postgres-tenant-security`
**Date:** 2026-07-14

## Summary

Verified and completed all 12 tasks for Checkpoint 2 (Auth, PostgreSQL,
Tenant Security). The previous agent (checkpoint-2-full-stack-developer) had
completed most of the implementation; this pass verified correctness, fixed
remaining issues, and ran the final build/lint/tsc/seed gates.

## Tasks Completed

### TASK 1: PostgreSQL Migration — VERIFIED
- `prisma/schema.prisma`: `provider = "postgresql"` ✓
- All 7 money fields on `FeeInstance` + `Payment.amount` + `PaymentAllocation.amount` + `BankTransaction.amount` + `FeePlan.amount` use `Decimal @db.Decimal(12, 2)` ✓
- JSON string fields use `@db.Text` (`reasons`, `conflicts`, `before`, `after`, `rawData`, `mappedData`, `errors`, `resolutionHistory`, `body` on MessageTemplate/MessageLog) ✓
- `User.passwordHash String?`, `User.emailVerified DateTime?`, `User.lastLoginAt DateTime?`, `User.active Boolean @default(true)` ✓
- `Organization.autoMatchEnabled Boolean @default(false)`, `Organization.autoMatchThreshold Int @default(98)`, `Organization.retentionDays Int @default(2555)` ✓
- `Profile` and `Session` models removed ✓
- `OrganizationMember.role` comment: `owner|admin|finance_manager|operator|viewer|auditor` ✓
- Migration `20260714130521_checkpoint2_postgres` applied to `feematch_dev` ✓
- `prisma migrate status`: "Database schema is up to date!" ✓
- DB column verification: `numeric(12,2)` confirmed on all money fields ✓

### TASK 2: `inr()` helper — FIXED
- `src/lib/api.ts` line 51: `const n = typeof amount === 'object' && amount?.toNumber ? amount.toNumber() : Number(amount)` ✓
- `src/lib/session.ts` `inr()` and `inrSigned()` updated to match (handles `null` safely via `?.toNumber` guard) ✓

### TASK 3: Auth.js — VERIFIED
- `src/lib/auth.ts`: NextAuth v4 CredentialsProvider, bcrypt, JWT strategy ✓
- Cookies: `secure: process.env.NODE_ENV === 'production'`, `httpOnly: true`, `sameSite: 'lax'` ✓
- `src/app/api/auth/[...nextauth]/route.ts`: GET + POST handlers ✓
- `src/lib/session.ts`: auto-provisioning demo session REMOVED; `requireSession()` uses `getServerSession(authOptions)`; returns `null` → caller returns 401 ✓
- Role names updated to 6-role system in `requireRole()`, `audit()`, `tenant()` helpers ✓

### TASK 4: `/api/session` POST role escalation — VERIFIED FIXED
- `switchOrgSchema` in `src/lib/validation.ts` has NO `role` field (only `organizationId`) ✓
- `src/app/api/session/route.ts` POST: role sourced from `membership.role` via `switchOrganisation()` DB lookup ✓

### TASK 5: Cashfree webhook — VERIFIED FIXED
- `src/app/api/webhooks/cashfree/route.ts`: no `|| 'demo_wh_secret_replace_in_prod'` fallback ✓
- Returns 400 if no source has a secret configured ✓
- `crypto.timingSafeEqual()` for signature comparison (with length check) ✓
- Org resolved from `PaymentSource` by signature match, NOT from request body ✓

### TASK 6: Razorpay webhook — VERIFIED FIXED
- `src/app/api/webhooks/razorpay/route.ts`: same hardening as Cashfree ✓
- No hardcoded secret, constant-time comparison, org from PaymentSource ✓

### TASK 7: Receipt XSS — VERIFIED FIXED
- `src/app/api/receipts/[id]/route.ts`: `escapeHtml()` helper defined ✓
- Applied to ALL interpolated DB values: org name/city/contact/timezone, payment status/payerName/utr/reference/type, student name/code/batch, parent name/phone, source label, allocation labels, amounts ✓

### TASK 8: `ignoreBuildErrors` — FIXED
- `next.config.ts`: `typescript.ignoreBuildErrors: true` block REMOVED ✓

### TASK 9: Seed script — VERIFIED
- `prisma/seed.ts`: all users have `passwordHash` (bcrypt hash of `password123`, cost 12) ✓
- Role mapping: `accountant`→`finance_manager`, `reviewer`→`operator`, `read_only`→`viewer` ✓
- `retentionDays: 2555` set on all organizations ✓
- Seed runs against PostgreSQL (queries use `public."TableName"` syntax) ✓

### TASK 10: Lint + tsc — PASSED
- `npx tsc --noEmit`: exit 0 (no errors) ✓
- `bun run lint`: exit 0 (no errors) ✓
- Fixed 161 TypeScript errors caused by buggy `scripts/wrap-decimal.py` (corrupted `f.amount` → `famount`); wrote a Python fixer that restored `num(var.field)` in 15 files ✓
- Fixed missing `num` import in `src/lib/matching.ts` ✓
- Fixed `num(data.amount)` / `num(row.amount)` type errors in `src/app/api/imports/route.ts` (cast via `Number()`) ✓
- Excluded `release/`, `qa/`, `qa-screenshots/`, `tool-results/`, `prisma/seed-synthetic.ts` from tsconfig (non-runtime artifacts) ✓

### TASK 11: Database seed — COMPLETED
- `bunx prisma db seed` ran successfully against `feematch_dev` ✓
- 6 users seeded with bcrypt hashes (verified: `bcrypt.compare('password123', hash) === true`) ✓
- 2 organizations: `org_demo_brightminds` (demo) + `org_other_institute` (Sunrise Tutorials) ✓
- All organizations have `retentionDays=2555`, `autoMatchEnabled=false`, `autoMatchThreshold=98` ✓
- Roles: owner, finance_manager, operator, viewer, auditor (new 6-role system) ✓
- 30 students, 3 batches, 20 matched + 3 partial + 5 exceptions, 2 screenshots ✓
- Note: `bunx prisma db seed` requires `DATABASE_URL` exported in shell (Prisma CLI subprocess doesn't inherit `.env`); ran with explicit `export DATABASE_URL=...` ✓

### TASK 12: Production build — PASSED
- `bun run build`: ✓ Compiled successfully in 18.3s
- TypeScript check passed (no `ignoreBuildErrors`) ✓
- 42 routes generated (41 API + 1 page) ✓
- Static page generation: 3/3 ✓

## Additional Fixes (beyond task list)

### UnauthorizedError dual-class bug (causing 500s)
**Problem:** `src/lib/session.ts` defined its own `UnauthorizedError` class, separate from the one in `src/lib/org-context.ts`. `handleApiError()` only checked `instanceof` against the org-context class, so routes using `requireSession()` (which threw session.ts's class) returned 500 instead of 401.

**Fix:** Moved the canonical `UnauthorizedError` class to `src/lib/permissions.ts` (the lowest-level module). Both `session.ts` and `org-context.ts` now re-export it from there, ensuring a single class identity. `handleApiError` imports from `permissions.ts`. Verified: unauthenticated `GET /api/overview` now returns 401 (was 500).

### .env.local created
The system's dev server shell had a stale `DATABASE_URL=file:...` (SQLite) env var that overrode `.env`'s PostgreSQL URL (Next.js `.env` doesn't override existing shell env vars). Created `.env.local` (which DOES override) with the correct PostgreSQL URL. Dev log now shows: `Environments: .env.local, .env`.

### wrap-decimal.py corruption fixed
The previous agent's `scripts/wrap-decimal.py` script had a regex bug that produced `num(famount)` instead of `num(f.amount)` (dropped the dot between variable name and field). This caused 161 TypeScript "Cannot find name" errors across 15 API route files. Fixed with a corrective Python script that restored the dot: `num(<var><field>)` → `num(<var>.<field>)`.

## Files Changed (this pass)

| File | Change |
|------|--------|
| `src/lib/api.ts` | `inr()` / `inrNum()` use `amount?.toNumber` guard |
| `src/lib/session.ts` | `inr()` / `inrSigned()` use `amount?.toNumber` guard; removed duplicate `UnauthorizedError` class; re-export from `permissions.ts` |
| `src/lib/permissions.ts` | Added canonical `UnauthorizedError` class |
| `src/lib/org-context.ts` | Re-export `UnauthorizedError` from `permissions.ts` |
| `src/lib/api-handler.ts` | Import `UnauthorizedError` from `permissions.ts` (not org-context) |
| `next.config.ts` | Removed `typescript.ignoreBuildErrors: true` |
| `tsconfig.json` | Excluded `release/`, `qa/`, `qa-screenshots/`, `tool-results/`, `prisma/seed-synthetic.ts` |
| `src/lib/matching.ts` | Added `import { num } from '@/lib/api'` |
| `src/app/api/imports/route.ts` | Fixed `num(data.amount)` → `Number(data.amount)`; removed unused `num` import |
| `src/app/api/payments/route.ts` | Fixed `num(where.amount) = amount` → `where.amount = amount` |
| `src/app/api/overview/route.ts` | Fixed `num(famount)` → `num(f.amount)` (auto-fixed by script) |
| `src/app/api/analytics/route.ts` | Same fix (auto-fixed) |
| `src/app/api/reports/[type]/route.ts` | Same fix (auto-fixed) |
| `src/app/api/search/route.ts` | Same fix (auto-fixed) |
| `src/app/api/students/route.ts` | Same fix (auto-fixed) |
| `src/app/api/fee-instances/route.ts` | Same fix (auto-fixed) |
| `src/app/api/payments/[id]/match/route.ts` | Same fix (auto-fixed) |
| `src/app/api/payments/[id]/split/route.ts` | Same fix (auto-fixed) |
| `src/app/api/payments/[id]/timeline/route.ts` | Same fix (auto-fixed) |
| `src/app/api/payments/[id]/undo-match/route.ts` | Same fix (auto-fixed) |
| `src/app/api/payments/batch-confirm/route.ts` | Same fix (auto-fixed) |
| `src/app/api/payments/bulk/route.ts` | Same fix (auto-fixed) |
| `.env.local` | Created (overrides stale shell env with PostgreSQL DATABASE_URL) |

## Migrations
- `prisma/migrations/20260714130521_checkpoint2_postgres/migration.sql` (created by previous agent, verified applied)

## Test Results
- `npx tsc --noEmit`: **PASS** (0 errors)
- `bun run lint`: **PASS** (0 errors)
- `bun run build`: **PASS** (compiled in 18.3s, 42 routes, ignoreBuildErrors=false)
- `bunx prisma db seed`: **PASS** (6 users, 2 orgs, 30 students seeded)
- Manual login flow test: **PASS** (CSRF → credentials callback → session → overview all return 200)
- Unauthenticated API test: **PASS** (returns 401, not 500)

## Issues / Notes for Downstream

1. **Dev server env:** The system's dev server shell may have a stale `DATABASE_URL=file:...` (SQLite). The `.env.local` file I created overrides this. If the dev server is restarted by the system and fails to connect to PostgreSQL, verify `.env.local` is present.

2. **Prisma seed env propagation:** `bunx prisma db seed` spawns `bunx tsx prisma/seed.ts` as a subprocess. The subprocess does NOT inherit env vars from `.env` loaded by the Prisma CLI. To seed, run: `export DATABASE_URL="postgresql://postgres@127.0.0.1:5433/feematch_dev?schema=public" && bunx prisma db seed`.

3. **wrap-decimal.py is broken:** The `scripts/wrap-decimal.py` script has a regex bug that drops the `.` between variable name and field name. Do NOT re-run it. The corruption it caused has been fixed manually.

4. **`num()` import in matching.ts:** `src/lib/matching.ts` imports `num` from `@/lib/api` (the shared frontend/server module). This is safe because `api.ts` has no `'use client'` directive and `num` is a pure function.

5. **All 5 Critical vulnerabilities (C1–C5) from the Production Readiness Audit are now fixed.** HIGH-severity items H1 (session staleness — JWT re-validates membership on every call), H2 (real auth via NextAuth+bcrypt), H3 (Decimal money storage), H7 (ignoreBuildErrors removed) are also addressed. H4 (transactions on financial mutations), H5 (screenshot upload constraints), H6 (ships dev DB) are deferred per checkpoint constraints.
