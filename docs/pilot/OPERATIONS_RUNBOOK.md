# FeeMatch Ops — Pilot Operations Runbook

## 1. Architecture

| Component | Technology | Status |
|-----------|-----------|--------|
| Frontend | Next.js 16 (App Router) | Production-ready |
| API | Next.js API Routes (37 routes) | Production-ready |
| Database | Prisma + SQLite (dev) / Supabase PostgreSQL (prod) | Migration SQL ready, requires provisioning |
| Authentication | Cookie-based session (dev) / Supabase Auth (prod) | Requires Supabase provisioning |
| File Storage | Local filesystem (dev) / Supabase Storage (prod) | Requires Supabase provisioning |
| RLS | Application-level (dev) / Database-level (prod) | SQL policies ready, requires PostgreSQL |
| Webhooks | Razorpay + Cashfree signature verification | Code ready, requires sandbox credentials |
| WhatsApp | Template-based send with consent gating | Code ready, requires Meta Cloud API credentials |
| Screenshot OCR | ZAI VLM SDK | Working in dev |
| Monitoring | Not configured | Requires Sentry/PostHog setup |

## 2. Database Migration

### Current state
- SQLite via Prisma
- 31 models, 37 API routes
- Seeded demo data (30 students, 23 payments, 9 exceptions)

### Production migration
1. Provision Supabase project
2. Run `supabase/migrations/001_initial_schema.sql`
3. Run `supabase/migrations/002_rls_policies.sql`
4. Update `DATABASE_URL` to PostgreSQL connection string
5. Update Prisma schema datasource to postgresql
6. Run `bun run db:push` to sync Prisma client
7. Run seed script against PostgreSQL
8. Verify record counts match

### Rollback plan
- Keep SQLite database as fallback
- Snapshot Supabase before migration
- If migration fails: revert DATABASE_URL, restart app

## 3. Authentication Migration

### Current state
- Auto-provisioning demo sessions (no real auth)
- Cookie-based session with `fm_session` cookie
- Role switching for demo purposes

### Production migration
1. Enable Supabase Auth (email/password)
2. Create `auth.users` entries for pilot users
3. Link `users.auth_uid` to `auth.users.id`
4. Replace session API route with Supabase session check
5. Remove auto-provisioning demo session
6. Implement invitation flow via Supabase Auth admin API

## 4. Storage Migration

### Current state
- Screenshots stored in `public/demo/uploads/`
- Publicly accessible via URL

### Production migration
1. Create private Supabase Storage buckets:
   - `payment-evidence` (screenshots)
   - `imports` (uploaded files)
   - `receipts` (generated receipts)
2. Upload files via Supabase Storage API
3. Generate signed URLs (15-minute expiry) for viewing
4. Storage paths include `organization_id` prefix
5. RLS policies on storage match database RLS

## 5. Security Checklist

| Check | Dev Status | Prod Status |
|-------|-----------|-------------|
| Tenant isolation | Application-level | RLS (SQL ready) |
| Role enforcement | Server-side (403) | Same + RLS |
| Webhook signature | HMAC SHA256 verified | Same |
| Webhook idempotency | Event ID dedup | Same |
| Audit log | Append-only | Same + RLS (no user INSERT) |
| Secrets in frontend | None | None |
| CSP headers | Not configured | Configured (next.config.ts) |
| HTTPS | Not enforced | HSTS header configured |
| Session expiration | 30 days | Configure via Supabase Auth |
| Rate limiting | Not configured | Requires Vercel Edge Middleware |
| File validation | MIME type check | Add size limit + magic bytes |

## 6. Deployment

### Staging
1. Push to `staging` branch
2. Vercel auto-deploys preview
3. Preview uses staging Supabase project
4. Run migrations against staging DB
5. Seed with demo data

### Production
1. Push to `main` branch
2. Vercel deploys to production
3. Production uses production Supabase project
4. Run migrations against production DB
5. Do NOT seed production with demo data

### Environment variables
- See `.env.example` for complete list
- Vercel: set in Project Settings → Environment Variables
- Supabase: set in Project Settings → Edge Functions

## 7. Background Jobs

| Job | Schedule | Implementation | Status |
|-----|----------|---------------|--------|
| Overdue fee checks | Daily 09:00 IST | Vercel Cron `/api/cron/overdue-checks` | Not implemented |
| WhatsApp reminder queue | Hourly | Vercel Cron `/api/cron/send-reminders` | Not implemented |
| Daily reconciliation summary | Daily 20:00 IST | Vercel Cron `/api/cron/daily-summary` | Not implemented |
| Webhook retry | Every 5 min | Vercel Cron `/api/cron/retry-webhooks` | Not implemented |
| Data retention cleanup | Weekly | Vercel Cron `/api/cron/cleanup` | Not implemented |

All jobs require `CRON_SECRET` header for authentication.

## 8. Monitoring

### Required monitoring
- **Sentry**: API errors, unhandled exceptions, performance
- **Supabase Dashboard**: Database health, auth events, storage usage
- **Vercel Analytics**: Page load, API response times
- **Custom alerts**: Webhook failures, message failures, RLS denials

### Correlation IDs
- Every API request generates a correlation ID
- Passed to audit log entries
- Included in error responses for support

## 9. Pilot Onboarding Checklist

For each pilot institute:

- [ ] Signed pilot agreement
- [ ] Create organization in Supabase
- [ ] Invite admin user via Supabase Auth
- [ ] Configure payment sources (bank label, UPI ID)
- [ ] Configure WhatsApp Business number
- [ ] Import student CSV
- [ ] Create fee plans and instances
- [ ] Import first bank statement
- [ ] Complete first reconciliation cycle
- [ ] Send first WhatsApp receipt
- [ ] Schedule review meeting

## 10. Known Limitations

1. **SQLite in development** — Production requires Supabase PostgreSQL (migration SQL ready)
2. **No real authentication** — Demo auto-provisions sessions (Supabase Auth migration documented)
3. **Public file storage** — Screenshots stored in `/public` (private Supabase Storage migration documented)
4. **No background jobs** — Cron endpoints not yet implemented (design documented)
5. **No rate limiting** — Not configured (Vercel Edge Middleware recommended)
6. **No backup/restore tested** — Requires production Supabase
7. **No monitoring** — Requires Sentry/PostHog setup
8. **Mobile reconciliation** — Uses compressed columns, not sequential workflow
9. **No formal accessibility audit** — Manual checks only, automated scan recommended
10. **No load testing** — Performance with 1000+ records untested

## 11. Go/No-Go Recommendation

**NO-GO for public launch.** The application is functionally complete and visually production-ready, but cannot safely serve real financial data until:

1. SQLite is replaced with Supabase PostgreSQL (migration SQL is ready)
2. Supabase Auth replaces demo auto-provisioning
3. Private Supabase Storage replaces public file storage
4. RLS is enabled and tested on a real PostgreSQL database
5. Background jobs are implemented
6. Monitoring and alerting are configured
7. Backup and restore are tested
8. Mobile reconciliation is redesigned for sequential workflow

**CONDITIONAL GO for controlled pilot** if the above are addressed and the pilot is limited to 3-5 institutes with enhanced monitoring and manual oversight.
