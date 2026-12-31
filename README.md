# FeeMatch Ops

**Fee Reconciliation SaaS for Indian Coaching Institutes**

FeeMatch Ops matches every payment to the correct student — without replacing existing bank accounts, UPI QR codes, Excel sheets, WhatsApp numbers, or ERP systems.

## Problem

Indian coaching institutes collect fees through multiple channels: bank transfers, UPI, cash, and payment gateways. Each payment arrives with varying levels of payer identification. Staff manually reconcile payments against student fee records — a slow, error-prone process that leads to:

- **Unallocated payments** sitting in bank accounts for weeks
- **Duplicate payments** not detected until parents complain
- **No audit trail** for financial decisions
- **Manual Excel reconciliation** taking 10+ hours per month
- **No multi-branch visibility** across the institute

## Solution

FeeMatch Ops provides:

- **Deterministic matching engine** — explainable, versioned rules match payments to students using phone, name, student code, amount, and historical relationships
- **Financial transaction engine** — atomic, audited, idempotent financial commands with row-level locking and invariant checks
- **Payment ingestion pipeline** — CSV/XLSX import with column mapping, normalization, duplicate detection, and preview-before-commit
- **Multi-tenant architecture** — organization-scoped data isolation with 6-role permission system
- **Reconciliation workflow** — staff review candidates with confidence bands, confirm or reject, and reverse decisions safely

## Tech Stack

- **Framework**: Next.js 16 (App Router) + React 19 + TypeScript 5
- **Database**: PostgreSQL 17 + Prisma ORM
- **Auth**: NextAuth.js v4 (CredentialsProvider + bcrypt)
- **UI**: Tailwind CSS 4 + shadcn/ui + Lucide icons
- **Testing**: Vitest + Playwright axe-core
- **Runtime**: Bun (also compatible with npm)

## Quick Start

Run commands from the project root with Node 22, Bun and Docker Compose installed.
For the full local stack, run `node scripts/init-local-env.mjs` followed by `docker compose up -d`.
Check progress with `docker compose logs -f web`. The web service installs dependencies, applies migrations,
builds the standalone app and serves it on localhost:3000. Demo accounts are optional.
Use the steps below for development on the host instead. Run only one web server on port 3000.

### Existing installations

Back up your databases before upgrading. The initializer never overwrites an existing .env.
Compare it with .env.example and set separate random hex passwords for the two databases,
matching DATABASE_URL and TEST_DATABASE_URL. Generate a fresh NEXTAUTH_SECRET as well.
Rotate any previously reused secrets wherever they were deployed.

The containers enforce SCRAM for network connections even with older data volumes.
For existing databases, changing the environment does not rotate a stored password.
Start the database containers, then run `docker compose exec -u postgres postgres psql -U postgres`
and enter `\password postgres` to set the matching password at the prompt.
Repeat for the postgres_test service with its own password. Keep existing volumes.

### Host development

```bash
# 1. Generate local credentials without overwriting existing settings
node scripts/init-local-env.mjs

# 2. Start PostgreSQL via Docker Compose
docker compose up -d postgres postgres_test

# 3. Install dependencies
bun install

# 4. Generate Prisma client
bunx prisma generate

# 5. Apply database migrations
bunx prisma migrate deploy

# 6. Seed demo data (idempotent — safe to run multiple times)
bun run db:seed

# 7. Start the development server
bun run dev
```

Open http://localhost:3000 and log in with:
- **Email**: `owner@demo.feematch.in`
- **Password**: `password123`

## Demo Data

The seed script creates:
- 2 organisations (BrightMinds Academy + Sunrise Tutorials)
- 6 users across 6 roles (owner, admin, finance_manager, operator, viewer, auditor)
- 30 students with contacts, batches, and fee instances
- 25 payments (20 matched, 3 partial, 5 exceptions, 1 duplicate)
- 2 fee plans, 3 batches, 3 payment sources

All data is **fictional**. No real personal information is used.

## Testing

Start the postgres_test service first. Integration tests reset the local feematch_test database.
Use only a disposable test database. Test files run serially so fixture resets cannot race.

```bash
# Run all tests
bun run test

# Run ledger formula tests
bun run test:ledger

# Type check
bun run typecheck

# Lint
bun run lint

# Production build
bun run build
```

## Project Structure

```
src/
├── app/                    # Next.js App Router pages + API routes
│   ├── api/                # REST API (auth, payments, reconciliation, imports, etc.)
│   └── page.tsx            # Main application shell
├── components/             # React UI components (shadcn/ui + custom)
├── lib/
│   ├── financial/          # Checkpoint 3: Financial transaction engine
│   ├── ingestion/          # Checkpoint 4A: Payment import pipeline
│   ├── matching/           # Checkpoint 4B: Deterministic matching engine
│   ├── auth.ts             # NextAuth.js configuration
│   ├── permissions.ts      # 6-role × 20-permission matrix
│   ├── org-context.ts      # Multi-tenant organisation context
│   └── db.ts               # Prisma client
├── __tests__/              # Integration + concurrency + security tests
docs/                       # Architecture + verification documentation
prisma/                     # Schema + migrations + seed
```

## Permissions

| Role | View | Import | Reconcile | Confirm | Refund | Reverse |
|------|------|--------|-----------|---------|--------|---------|
| Owner | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Admin | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Finance Manager | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Operator | ✓ | — | ✓ | ✓ | — | — |
| Viewer | ✓ | — | — | — | — | — |
| Auditor | ✓ | — | — | — | — | — |

## License

MIT — see [LICENSE](LICENSE)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md)

## Security

See [SECURITY.md](SECURITY.md)
