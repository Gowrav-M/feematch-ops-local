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

```bash
# 1. Copy environment config
cp .env.example .env

# 2. Start PostgreSQL via Docker Compose
docker compose up -d postgres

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
