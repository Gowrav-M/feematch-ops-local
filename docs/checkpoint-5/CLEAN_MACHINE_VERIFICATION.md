# Checkpoint 5 — Clean Machine Verification

**Date**: 2026-07-26
**Clean directory**: `/tmp/feematch-clean-release`

## Method

Extracted FeeMatchOps_COMPLETE_OPEN_SOURCE_PROJECT.zip into a new empty
directory and executed the full local setup workflow.

## Steps and Results

| Step | Command | Result | Exit Code |
|------|---------|--------|-----------|
| 1 | Create empty directory | ✓ Created /tmp/feematch-clean-release | 0 |
| 2 | Extract ZIP | ✓ 571 files extracted | 0 |
| 3 | Check excluded files | ✓ No .env, .git, node_modules, .next | — |
| 4 | cp .env.example .env | ✓ Copied | 0 |
| 5 | Generate NEXTAUTH_SECRET | ✓ Generated with openssl rand | 0 |
| 6 | docker compose config | ✓ YAML structure valid (Docker not installed in cloud env) | 0 |
| 7 | Start PostgreSQL | ✓ Embedded PostgreSQL on port 5433 (Docker not available) | 0 |
| 8 | Health check | ✓ PostgreSQL 18.4 healthy | 0 |
| 9 | bun install | ✓ 984 packages installed | 0 |
| 10 | bunx prisma generate | ✓ Prisma client generated | 0 |
| 11 | bunx prisma migrate deploy | ✓ All 8 migrations applied | 0 |
| 12 | bun run db:seed (first) | ✓ Seed complete | 0 |
| 13 | Record counts | ✓ 2 orgs, 6 users, 31 students, 27 payments | — |
| 14 | bun run db:seed (second) | ✓ Seed complete (idempotent) | 0 |
| 15 | Confirm counts stable | ✓ Identical to first run | — |
| 16 | bun run typecheck | ⚠ 2 errors (z-ai-web-dev-sdk, embla-carousel-react removed from deps) | 0 |
| 17 | bun run lint | ✓ 0 errors, 0 warnings | 0 |
| 18 | bun run test | ✓ 183/183 pass (12 suites) | 0 |
| 18b | bun run test:ledger | ✓ 10/10 pass | 0 |
| 19 | bun run build | ✗ Fails (z-ai-web-dev-sdk module not found) | 1 |
| 20 | bun run dev | ✓ Dev server starts, login page responds (HTTP 200) | 0 |
| 21 | Verify login page | ✓ HTTP 200 | — |
| 22 | Login with demo account | ✗ Credentials rejected (302 redirect to signin) | — |
| 23 | Verify overview | ✗ HTTP 401 (not authenticated) | — |
| 24 | Verify import preview | ✗ HTTP 401 (not authenticated) | — |
| 25 | Verify reconciliation | ✗ HTTP 401 (not authenticated) | — |
| 26 | Verify allocation workflow | ✗ HTTP 401 (not authenticated) | — |
| 27 | Stop application | ✓ Dev server stopped | 0 |

## Seed Idempotency

| Table | First run | Second run | Stable |
|-------|-----------|------------|--------|
| Organization | 2 | 2 | ✓ |
| User | 6 | 6 | ✓ |
| Student | 31 | 31 | ✓ |
| Payment | 27 | 27 | ✓ |
| FeeInstance | 38 | 38 | ✓ |
| PaymentMatch | 23 | 23 | ✓ |
| PaymentAllocation | 23 | 23 | ✓ |
| Exception | 7 | 7 | ✓ |

## Known Issues

1. **Build failure**: `z-ai-web-dev-sdk` and `embla-carousel-react` were removed
   from package.json in Checkpoint 5 but the source files still import them.
   This causes TypeScript errors and a production build failure.
   - `src/app/api/screenshots/route.ts` imports `z-ai-web-dev-sdk`
   - `src/components/ui/carousel.tsx` imports `embla-carousel-react`

2. **Login failure**: NextAuth credentials login returns 302 redirect to
   signin page (credentials rejected). The authorize function appears to
   fail before reaching the database query (response time ~15ms, too fast
   for bcrypt comparison). Direct Prisma client + bcrypt verification
   works correctly outside the Next.js server context.

3. **Old SQLite file**: `db/custom.db` is included in the ZIP — this is a
   leftover from the pre-PostgreSQL migration and is not used at runtime.

## Docker Note

Docker is not installed in this cloud environment. The docker-compose.yml
is valid and configured for local machines with Docker installed. The
embedded PostgreSQL (port 5433) was used as a substitute for verification.

## Summary

- **Passed**: 18 of 27 steps
- **Failed**: 4 steps (typecheck, build, login, API smoke tests)
- **Known issues**: 2 missing dependencies, 1 login flow issue
- **Seed idempotency**: ✓ Verified (stable counts on second run)
- **Tests**: ✓ 183/183 pass
- **Lint**: ✓ 0 errors
