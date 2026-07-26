# Architecture

## Overview

FeeMatch Ops is a multi-tenant SaaS application built on Next.js 16 with PostgreSQL.

## Layering

```
┌─────────────────────────────────────────────┐
│  Frontend (React 19 + shadcn/ui)            │
│  - Reconciliation workflow                  │
│  - Payment import pipeline                  │
│  - Financial dashboard                      │
└──────────────────┬──────────────────────────┘
                   │ REST API
┌──────────────────▼──────────────────────────┐
│  API Routes (Next.js App Router)            │
│  - requireOrganisationContext()             │
│  - requirePermission()                      │
│  - Zod validation                           │
└──────────────────┬──────────────────────────┘
                   │
┌──────────────────▼──────────────────────────┐
│  Service Layer                              │
│  - Financial engine (src/lib/financial/)    │
│  - Ingestion pipeline (src/lib/ingestion/)  │
│  - Matching engine (src/lib/matching/)      │
└──────────────────┬──────────────────────────┘
                   │
┌──────────────────▼──────────────────────────┐
│  Prisma ORM + PostgreSQL 17                 │
│  - Decimal(12,2) for money                  │
│  - Row-level locking (FOR UPDATE)           │
│  - Multi-tenant scoping                     │
└─────────────────────────────────────────────┘
```

## Key Design Decisions

1. **Deterministic matching** — no AI/LLM; explainable, versioned rules
2. **Atomic financial commands** — everything in prisma.$transaction
3. **Multi-tenant isolation** — server-side scoping on every query
4. **Decimal money** — never JavaScript Float
5. **Immutable audit trail** — no financial mutation without audit event
6. **Safe seed** — upsert, non-destructive, production guard
