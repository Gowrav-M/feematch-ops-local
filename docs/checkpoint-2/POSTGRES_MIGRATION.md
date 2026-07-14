# Checkpoint 2 — PostgreSQL Migration

**Date:** 2026-07-14
**Status:** Complete

---

## 1. Money Storage Convention

**Decision:** PostgreSQL `NUMERIC(12,2)` via Prisma `Decimal @db.Decimal(12,2)`.

**Why NUMERIC over integer paise:**
- Prisma's `Decimal` type uses `decimal.js` internally — exact decimal arithmetic, no floating-point rounding.
- `NUMERIC(12,2)` supports amounts up to ₹99,99,99,99,999.99 (10 digits + 2 paise) — sufficient for coaching-institute fees.
- The `inr()` formatting helper converts `Prisma.Decimal` to display string via `.toNumber()` only at the presentation boundary.
- All application-level arithmetic uses `Prisma.Decimal` methods (`.add()`, `.sub()`, `.mul()`, `.div()`).

**Conversion boundary:** The Prisma client. All application code receives `Prisma.Decimal` objects from queries. The `inr()` function in `src/lib/api.ts` accepts `Decimal | number | string | null | undefined` and converts at the display boundary only.

---

## 2. Migration Applied

**Migration name:** `20260714130521_checkpoint2_postgres`
**Database:** `feematch_dev` (PostgreSQL 17.10 on port 5433)

### Changes from SQLite schema:
- `provider` changed from `"sqlite"` to `"postgresql"`.
- All `Float` money fields changed to `Decimal @db.Decimal(12,2)`:
  - `FeeInstance`: `amount`, `paidAmount`, `discount`, `scholarship`, `waiver`, `lateFee`, `refundAmount`
  - `FeePlan`: `amount`
  - `Payment`: `amount`
  - `BankTransaction`: `amount`
  - `PaymentAllocation`: `amount`
  - `MatchSuggestion`: `score` (changed to `Decimal @db.Decimal(5,2)`)
  - `ExtractedPaymentField`: `confidence` (changed to `Decimal @db.Decimal(5,4)`)
- JSON string fields marked `@db.Text` for efficient storage.
- `User` model: added `passwordHash`, `emailVerified`, `lastLoginAt`, `active` fields.
- `Organization` model: added `autoMatchEnabled`, `autoMatchThreshold`, updated `retentionDays` default to 2555 (7 years).
- `OrganizationMember.role`: comment updated to new 6-role system.
- Removed `Profile` model (dead code — never referenced).
- Removed `Session` model (Auth.js manages sessions via JWT, not DB).

---

## 3. Local PostgreSQL Setup

### Option A: Using the extracted PostgreSQL binaries

```bash
# PostgreSQL 17 binaries are at /tmp/pg17/usr/lib/postgresql/17/bin/
export PGDATA=/tmp/pgdata
export PGPORT=5433

# Initialize (first time only)
/tmp/pg17/usr/lib/postgresql/17/bin/initdb -D $PGDATA --auth=trust -U postgres

# Start
/tmp/pg17/usr/lib/postgresql/17/bin/pg_ctl -D $PGDATA -l /tmp/pglog -o "-p $PGPORT -k /tmp" start

# Create databases
/tmp/pg17/usr/lib/postgresql/17/bin/psql -h 127.0.0.1 -p $PGPORT -U postgres -c "CREATE DATABASE feematch_dev;"
/tmp/pg17/usr/lib/postgresql/17/bin/psql -h 127.0.0.1 -p $PGPORT -U postgres -c "CREATE DATABASE feematch_test;"
```

### Option B: Using Supabase

1. Create a project at https://supabase.com
2. Get the connection string from Settings → Database
3. Set `DATABASE_URL` in `.env`

### .env configuration

```env
DATABASE_URL=postgresql://postgres@127.0.0.1:5433/feematch_dev?schema=public
TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5433/feematch_test?schema=public
```

---

## 4. Migration Application

```bash
# Apply migration to dev database
bunx prisma migrate dev

# Apply to test database
DATABASE_URL=postgresql://postgres@127.0.0.1:5433/feematch_test?schema=public bunx prisma migrate dev

# Generate Prisma client
bunx prisma generate

# Seed dev database
DATABASE_URL=postgresql://postgres@127.0.0.1:5433/feematch_dev?schema=public bunx prisma db seed
```

---

## 5. Migration Rollback

```bash
# Rollback is NOT automatic with Prisma migrate dev.
# To rollback:
# 1. Drop the database
# 2. Recreate and re-apply previous migration (if any)

# For development:
/tmp/pg17/usr/lib/postgresql/17/bin/psql -h 127.0.0.1 -p 5433 -U postgres -c "DROP DATABASE feematch_dev;"
/tmp/pg17/usr/lib/postgresql/17/bin/psql -h 127.0.0.1 -p 5433 -U postgres -c "CREATE DATABASE feematch_dev;"
bunx prisma migrate dev
bunx prisma db seed
```

---

## 6. Seed Execution

```bash
# The seed script creates:
# - 2 organisations (demo + other)
# - 6 users (owner, accountant→finance_manager, reviewer→operator, read_only→viewer, auditor, other owner)
# - All with passwordHash (bcrypt hash of "password123")
# - 2 branches, 3 batches
# - 30 students with contacts
# - 3 fee plans, fee instances
# - Payment sources, payments, matches, allocations
# - Message templates, audit logs

export DATABASE_URL="postgresql://postgres@127.0.0.1:5433/feematch_dev?schema=public"
bunx prisma db seed
```
