# Checkpoint 3 — Architecture

## Overview

Checkpoint 3 adds a **Financial Transaction Service Layer** between the API
routes and the database. Every financial mutation now flows through this
layer, which enforces:

- authenticated organisation context
- server-side permission checks
- strict Zod validation
- organisation ownership verification
- idempotency
- `prisma.$transaction` atomicity
- row-level locking (`SELECT ... FOR UPDATE`)
- Prisma Decimal arithmetic (never JavaScript Float)
- financial invariant checks
- immutable audit events in the same transaction
- typed deterministic results
- full rollback on any failure

## Layering

```
┌─────────────────────────────────────────────────────────┐
│  API routes (src/app/api/...)                           │
│  - requireOrganisationContext() (Checkpoint 2 auth)     │
│  - requirePermission() (Checkpoint 2 RBAC)              │
│  - toFinancialContext() adapter                         │
│  - toNextResponse() envelope                            │
└──────────────────────┬──────────────────────────────────┘
                       │
┌──────────────────────▼──────────────────────────────────┐
│  Financial Service Layer (src/lib/financial/)           │
│  - withIdempotency() — key + request hash + P2002 catch │
│  - prisma.$transaction — atomic mutation + audit        │
│  - SELECT ... FOR UPDATE — row-level locking            │
│  - Decimal arithmetic — exact money calculations        │
│  - checkPaymentInvariants / checkFeeInstanceInvariants  │
│  - writeAudit() — last write in every transaction (I7)  │
└──────────────────────┬──────────────────────────────────┘
                       │
┌──────────────────────▼──────────────────────────────────┐
│  Prisma + PostgreSQL 18                                 │
│  - Decimal(12,2) columns (NUMERIC)                      │
│  - UNIQUE(organizationId, key) on IdempotencyKey        │
│  - UNIQUE(organizationId, utr) on Payment               │
│  - Foreign keys with ON DELETE CASCADE                  │
└─────────────────────────────────────────────────────────┘
```

## Files

### Foundation (`src/lib/financial/`)

| File | Purpose |
|------|---------|
| `types.ts` | `FinancialContext`, `FinancialResult<T>` (discriminated union), Decimal helpers |
| `errors.ts` | Error codes, `toHttpStatus()` mapping, error factories |
| `validation.ts` | Strict Zod schemas for all 13 commands |
| `context.ts` | `toFinancialContext()` adapter from Checkpoint 2 `OrganisationContext` |
| `audit.ts` | `writeAudit()` — last write in every transaction (I7) |
| `invariants.ts` | I1–I4 invariant checks |
| `balances.ts` | Shared Decimal balance helpers |
| `idempotency.ts` | `withIdempotency()` with concurrent-key handling |
| `api-response.ts` | `toNextResponse()`, `financialHandleError()` |
| `index.ts` | Barrel export |

### Commands (`src/lib/financial/`)

| File | Command | Permission |
|------|---------|------------|
| `create-payment.ts` | `createPayment` | `payments.import` |
| `allocate-payment.ts` | `allocatePayment` | `payments.reconcile` |
| `split-payment.ts` | `splitPayment` | `payments.reconcile` |
| `create-student-credit.ts` | `createStudentCredit` | `payments.reconcile` |
| `consume-student-credit.ts` | `consumeStudentCredit` | `payments.reconcile` |
| `reverse-credit.ts` | `reverseCredit` | `payments.reconcile` |
| `reverse-allocation.ts` | `reverseAllocation` | `payments.reconcile` |
| `issue-refund.ts` | `issueRefund` | `refunds.issue` |
| `reverse-refund.ts` | `reverseRefund` | `refunds.issue` |
| `mark-payment-duplicate.ts` | `markPaymentDuplicate` / `unmarkPaymentDuplicate` | `payments.reconcile` |
| `confirm-payment-match.ts` | `confirmPaymentMatch` | `payments.reconcile` |
| `generate-receipt.ts` | `generateReceipt` | `receipts.generate` |

### Tests (`src/__tests__/financial/`)

| File | Tests | Purpose |
|------|-------|---------|
| `test-harness.ts` | — | Embedded PostgreSQL 18 on port 5434, fixtures, reset |
| `financial-integration.test.ts` | 36 | All 23 required functional scenarios |
| `financial-concurrency.test.ts` | 6 | All 6 required concurrency scenarios |

## Database

PostgreSQL 18 (embedded via `embedded-postgres` npm for dev/test; Supabase
for production). All money columns use `Decimal @db.Decimal(12,2)`.

### Checkpoint 3 tables

- `IdempotencyKey` — `(organizationId, key)` UNIQUE, stores `resultJson` for replay
- `StudentCredit` — credit from payment surplus/adjustment/reversal
- `CreditConsumption` — auditable record of each credit consumption (links credit → fee instance)
- `Refund` — refund against a payment
- `Reversal` — compensating record for allocations/refunds/credits/consumptions

### Migrations

| Migration | Description |
|-----------|-------------|
| `20260723040000_checkpoint3_financial_engine` | IdempotencyKey, StudentCredit, Refund, Reversal (pre-existing) |
| `20260724010000_checkpoint3_idempotency_extend` | Adds `resultJson`/`errorCode`/`errorMessage` to IdempotencyKey; adds `CreditConsumption` table |

## Checkpoint 2 preservation

All Checkpoint 2 authentication and security code is preserved unchanged:

- `src/lib/auth.ts` — NextAuth.js with CredentialsProvider + bcrypt
- `src/lib/session.ts` — `requireSession()`, `tenant()`, `audit()`
- `src/lib/org-context.ts` — `requireOrganisationContext()`
- `src/lib/permissions.ts` — 6 roles × 17 permissions
- `src/lib/api-handler.ts` — `handleApiError()`
- All Checkpoint 2 tests (62 tests) still pass
