# FeeMatch Ops — Deployment Runbook

**Date:** 2026-07-14
**Status:** Outline (to be completed in Checkpoint 7)

---

## 1. Staging Environment

- **Platform:** Vercel (or Docker + managed PostgreSQL)
- **Database:** Supabase managed PostgreSQL
- **Storage:** Supabase Storage (for screenshots, receipts)
- **Job Queue:** Inngest
- **Domain:** `staging.feematch.in` (TLS via Vercel/Supabase)

## 2. Production Build

```bash
bun install
bun run build
# Deploy to Vercel:
vercel --prod
# Or Docker:
docker build -t feematch-ops .
docker run -p 3000:3000 feematch-ops
```

## 3. Environment Variables

See `.env.example` (to be created in Checkpoint 2).

Required:
- `DATABASE_URL` — PostgreSQL connection string
- `NEXTAUTH_SECRET` — random 32-byte hex
- `NEXTAUTH_URL` — `https://staging.feematch.in`
- `RAZORPAY_WEBHOOK_SECRET` — from Razorpay dashboard
- `CASHFREE_WEBHOOK_SECRET` — from Cashfree dashboard
- `WHATSAPP_API_TOKEN` — Meta Cloud API token
- `WHATSAPP_PHONE_NUMBER_ID` — Meta phone number ID
- `SENTRY_DSN` — Sentry project DSN
- `INNGEST_EVENT_KEY` — Inngest event key
- `INNGEST_SIGNING_KEY` — Inngest signing key
- `SUPABASE_URL` — Supabase project URL
- `SUPABASE_SERVICE_ROLE_KEY` — Supabase service role key (migrations only)

## 4. Database Migrations

```bash
# Apply migrations
bun run db:migrate

# Rollback (if supported)
bun run db:migrate:rollback
```

## 5. Demo Organisation & Synthetic Data

```bash
# Seed synthetic data (not real customer data)
bun run db:seed -- --synthetic
```

## 6. Health Checks

- `GET /api/health` — checks DB connectivity, returns 200/503.
- Vercel/Load balancer probes `/api/health` every 30 seconds.

## 7. Background Worker Deployment

Inngest functions are deployed as part of the Next.js app (no separate worker process needed if using Inngest Cloud).

## 8. Post-Deploy Smoke Test

1. Visit `/` — should redirect to login.
2. Login with test user.
3. Navigate all 11 views — all should render.
4. Open command palette (⌘K) — should work.
5. Open payment detail — timeline should show business-readable events.
6. Open fee ledger — closing balance should show Outstanding/Credit/Settled labels.

## 9. Rollback Procedure

1. Vercel: revert to previous deployment via dashboard.
2. Database: `bun run db:migrate:rollback` (if migration is reversible).
3. Notify team via incident channel.

## 10. Migration Rollback Instructions

Each migration must include a `down` script. Document the rollback steps for each migration in the migration file header.
