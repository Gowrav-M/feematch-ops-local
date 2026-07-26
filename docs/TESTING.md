# Testing

## Commands

```bash
bun run test          # All unit/integration tests
bun run test:ledger   # Ledger formula tests
bun run typecheck     # TypeScript type check
bun run lint          # ESLint
bun run build         # Production build
```

## Test Suites

| Suite | Tests | What it covers |
|-------|-------|----------------|
| permissions.test.ts | 12 | Role-permission matrix |
| security-regression.test.ts | 11 | Checkpoint 2 security fixes |
| database.test.ts | 13 | Prisma model validation |
| auth.test.ts | 9 | NextAuth credentials |
| tenant-isolation.test.ts | 10 | Cross-org data isolation |
| rate-limit.test.ts | 7 | Rate limiter behaviour |
| financial-integration.test.ts | 36 | All 13 financial commands |
| financial-concurrency.test.ts | 6 | Concurrent allocation/refund races |
| ingestion-integration.test.ts | 39 | CSV/XLSX import + file security |
| matching-integration.test.ts | 29 | Matching engine + decisions |
| matching-concurrency-hardening.test.ts | 10 | Atomic decisions + race safety |
| performance.test.ts | 1 | 10K students / 1K payments |

## Test Database

Tests use a separate PostgreSQL database (TEST_DATABASE_URL). The embedded
PostgreSQL cluster on port 5434 is used for test isolation.

## Running Tests

```bash
# Start PostgreSQL
docker compose up -d postgres_test

# Apply migrations to test database
DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5433/feematch_test?schema=public" bunx prisma migrate deploy

# Run all tests
bun run test
```
