# Checkpoint 2 — Baseline

**Date:** 2026-07-14
**Branch:** `checkpoint-2-auth-postgres-tenant-security`
**Base commit:** `3de856cf02c77324b5ce887d33ad12be0652ca81`

---

## Recorded State (before Checkpoint 2 changes)

| Item | Value |
|------|-------|
| Git commit | `3de856cf02c77324b5ce887d33ad12be0652ca81` |
| Git branch (created) | `checkpoint-2-auth-postgres-tenant-security` |
| Production build | ✓ Pass (Compiled successfully in 16.5s) |
| Ledger tests | ✓ 10/10 pass |
| `ignoreBuildErrors` | `true` (to be removed in this checkpoint) |
| Environment variables | `DATABASE_URL` only |
| Prisma migrations | None (using `db:push` against SQLite) |
| Database | SQLite at `db/custom.db` |
| Axe (last recorded) | 23/23 scans, 0 critical, 0 serious |

## Current Environment-Variable Names

- `DATABASE_URL` — SQLite connection string

## Current Prisma Migration Status

- No migration files exist.
- Schema is applied via `prisma db push` against `db/custom.db`.
- `supabase/migrations/001_initial_schema.sql` and `002_rls_policies.sql` exist but are **not connected** to the Prisma ORM — they are standalone SQL files not applied by Prisma.

## What This Checkpoint Will Change

1. **PostgreSQL migration** — switch Prisma datasource from SQLite to PostgreSQL, generate proper migrations, use `Decimal` for money.
2. **Auth.js** — remove demo auto-session, implement real authentication with credentials provider, secure cookies, CSRF protection.
3. **Organisation context** — `requireOrganisationContext()` helper that rejects unauthenticated, inactive, or spoofed requests.
4. **Roles and permissions** — 6 roles (Owner, Administrator, Finance Manager, Reconciliation Operator, Viewer, Auditor), 17 explicit permissions, server-side enforcement.
5. **5 critical security fixes** — demo auto-provision, role escalation, webhook secret fallback, receipt XSS, webhook org spoofing.
6. **Zod input validation** — on all security-sensitive routes.
7. **Tenant isolation** — server-side scoping + investigation of RLS compatibility with Prisma + Supabase pooler.
8. **Automated tests** — auth, tenant isolation, permissions, security regression, DB migration — running against PostgreSQL.
9. **Remove `ignoreBuildErrors: true`** — fix all type errors.
10. **`.env.example`** — already created in Checkpoint 1, will be updated with new vars.
