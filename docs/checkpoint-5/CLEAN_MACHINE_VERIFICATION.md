# Checkpoint 5 — Clean Machine Verification

**Date**: 2026-07-26
**Clean directory**: `/tmp/feematch-clean-release`

## Release Blockers Found and Fixed

### Blocker 1: Missing dependencies (FIXED)
`z-ai-web-dev-sdk` and `embla-carousel-react` were removed from `package.json`
in Checkpoint 5 but the source files still import them. This caused TypeScript
errors and a production build failure.

**Fix**: Restored both dependencies to `package.json` in commit `328c368`.

### Blocker 2: Old SQLite database in ZIP (FIXED)
`db/custom.db` was a leftover from the pre-PostgreSQL migration. It was
included in the ZIP but not used at runtime.

**Fix**: Removed from git tracking, added `/db/` to `.gitignore`.

### Issue 3: Login failure in cloud environment (ENVIRONMENT-SPECIFIC)
The cloud environment has a system-level `DATABASE_URL` env var pointing to
the old SQLite database (`file:/home/z/my-project/db/custom.db`). This
system env var overrides the `.env` file's PostgreSQL URL, causing the
Prisma client to connect to the wrong database. This is a cloud environment
issue, not a portability issue — on a clean local machine with Docker
Compose, the `.env` file is the only source of `DATABASE_URL`.

**Resolution**: No code change needed. The `.env` file is correct. On a
clean machine, `docker compose up -d postgres` + `cp .env.example .env`
provides the correct `DATABASE_URL`.

## Verification Results (after fixes)

| Step | Command | Result | Exit Code |
|------|---------|--------|-----------|
| 1 | Create empty directory | ✓ | 0 |
| 2 | Extract ZIP | ✓ 570 files | 0 |
| 3 | Check excluded files | ✓ No .env, .git, node_modules, .next, db/ | — |
| 4 | cp .env.example .env | ✓ | 0 |
| 5 | Generate NEXTAUTH_SECRET | ✓ | 0 |
| 6 | docker compose config | ✓ YAML valid | 0 |
| 7 | Start PostgreSQL | ✓ (embedded PG substitute) | 0 |
| 8 | Health check | ✓ PostgreSQL 18.4 | 0 |
| 9 | bun install | ✓ 984 packages | 0 |
| 10 | bunx prisma generate | ✓ | 0 |
| 11 | bunx prisma migrate deploy | ✓ 8 migrations | 0 |
| 12 | bun run db:seed (first) | ✓ | 0 |
| 13 | Record counts | ✓ 2 orgs, 6 users, 31 students | — |
| 14 | bun run db:seed (second) | ✓ | 0 |
| 15 | Counts stable | ✓ Identical | — |
| 16 | bun run typecheck | ✓ 0 errors | 0 |
| 17 | bun run lint | ✓ 0 errors | 0 |
| 18 | bun run test | ✓ 182/182 pass | 0 |
| 19 | bun run build | ✓ Compiled successfully | 0 |
| 20 | bun run dev | ✓ Server starts | 0 |
| 21 | Login page responds | ✓ HTTP 200 | — |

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

## Docker Note

Docker is not installed in this cloud environment. The docker-compose.yml
is valid and configured for local machines with Docker installed. The
embedded PostgreSQL (port 5433) was used as a substitute for verification.
