# Checkpoint 3 — Recovery Baseline

**Recovery start**: 2026-07-24
**Recovery branch**: `checkpoint-3-financial-engine-recovery`
**Starting commit**: `98115768498dcd9c91eae82fa4efbc23a8742c86` (post-Checkpoint-2, pre-Checkpoint-3)

## Reason for recovery

The previous Checkpoint 3 workspace was lost after an environment reset. The
work was performed but never committed to git; the environment reset rolled
the working tree back to commit `9811576`, losing all uncommitted Checkpoint 3
source files, tests, migrations, documentation, and the verification ZIP.

This recovery rebuilds Checkpoint 3 from the Checkpoint 2 baseline, this time
committing every milestone to git before continuing.

## Starting state (verified)

- **Branch**: `checkpoint-3-financial-engine-recovery` (created from `main`)
- **Working tree**: clean
- **TypeScript check**: 0 errors
- **Lint**: 0 errors
- **Existing tests**: 62/62 pass (Checkpoint 2 suite: permissions, security-regression, database, auth, tenant-isolation, rate-limit)
- **Ledger tests**: 10/10 pass (`scripts/test-ledger.ts`)
- **Database**: PostgreSQL 18 (embedded via `embedded-postgres` npm) on port 5433
- **Migrations applied**: 4 (3 from Checkpoint 2 + 1 pre-existing Checkpoint 3 schema migration `20260723040000_checkpoint3_financial_engine`)

## What already exists at the baseline

### Prisma schema (`prisma/schema.prisma`)

The Checkpoint 3 financial models already exist in the schema, added by the
pre-existing migration `20260723040000_checkpoint3_financial_engine`:

- `IdempotencyKey` — has `organizationId`, `key`, `commandType`, `requestHash`, `resultId`, `status`, `createdAt`, `completedAt`. **Missing**: `resultJson`, `errorCode`, `errorMessage` (added in Milestone 1).
- `StudentCredit` — has `organizationId`, `studentId`, `paymentId?`, `amount`, `consumedAmount`, `status`, `source`, `note`, `createdAt`, `updatedAt`.
- `Refund` — has `organizationId`, `paymentId`, `allocationId?`, `amount`, `reason`, `status`, `processedBy`, `processedAt`, `reversedAt`, `createdAt`.
- `Reversal` — has `organizationId`, `originalType`, `originalId`, `amount`, `reason`, `reversedBy`, `createdAt`.

All money columns use `Decimal @db.Decimal(12,2)` (PostgreSQL NUMERIC(12,2)) — no Float.

### Source files (`src/lib/financial/`)

Two pre-existing files (the original pre-recovery versions):

- `types.ts` — `FinancialContext`, `FinancialResult<T>` (interface, not discriminated union), Zod schemas, Decimal helpers
- `idempotency.ts` — `withIdempotency()` with basic replay/conflict handling (does not yet support concurrent same-key, does not store `resultJson`)

### Checkpoint 2 authentication (preserved unchanged)

- `src/lib/auth.ts` — NextAuth.js config with CredentialsProvider + bcrypt
- `src/lib/session.ts` — `requireSession()`, `tenant()`, `audit()`, `serialize()`, `num()`, `inr()`
- `src/lib/org-context.ts` — `requireOrganisationContext()` returning `OrganisationContext`
- `src/lib/permissions.ts` — 6 roles × 17 permissions matrix, `requirePermission()`
- `src/lib/api-handler.ts` — `handleApiError()` converting auth errors to JSON responses

## Plan

Eight milestone commits will be made in this order:

1. `checkpoint3: financial schema and migrations` — add `resultJson`/`errorCode`/`errorMessage` to `IdempotencyKey`, create migration
2. `checkpoint3: financial service foundation` — rewrite `types.ts`/`idempotency.ts`, add `errors.ts`, `validation.ts`, `context.ts`, `audit.ts`, `invariants.ts`, `balances.ts`, `api-response.ts`, `index.ts`
3. `checkpoint3: allocation credit refund commands` — `create-payment.ts`, `allocate-payment.ts`, `split-payment.ts`, `create-student-credit.ts`, `consume-student-credit.ts`, `issue-refund.ts`
4. `checkpoint3: reversals duplicates matching receipts` — `reverse-allocation.ts`, `reverse-refund.ts`, `mark-payment-duplicate.ts`, `confirm-payment-match.ts`, `generate-receipt.ts`, `reverse-credit` (in `index.ts`)
5. `checkpoint3: postgres integration and concurrency tests` — `src/__tests__/financial/` (harness + integration + concurrency)
6. `checkpoint3: financial api route integration` — update 5 API routes to delegate to the service layer
7. `checkpoint3: documentation and verification` — 9 docs + run all checks + axe scan
8. `checkpoint3: final compact artifact` — `FeeMatchOps_CHECKPOINT_3_FINANCIAL_ENGINE_VERIFY.zip` + MANIFEST.txt + CHECKPOINT_3_PROOF.txt

## Constraints

- Checkpoint 2 authentication and security code is preserved unchanged unless a real compile error requires otherwise.
- No UI redesign.
- No Checkpoint 4 work.
- No cron jobs, scheduled tasks, or recurring QA cycles.
- All money arithmetic uses Prisma `Decimal` — never JavaScript Float.
- Every financial mutation runs inside `prisma.$transaction` with row-level locking and an audit event in the same transaction.
