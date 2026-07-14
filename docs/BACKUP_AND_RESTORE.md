# FeeMatch Ops — Backup and Restore

**Date:** 2026-07-14
**Status:** Outline (to be completed in Checkpoint 7)

---

## 1. Backup Strategy

### Database (PostgreSQL on Supabase)
- **Automated daily backups** — Supabase managed, retained 7 days.
- **Point-in-time recovery (PITR)** — available on Supabase Pro plan, retained 7 days.
- **Manual backup before migrations** — `pg_dump` taken before every migration deployment.

### File Storage (Supabase Storage)
- Screenshots and receipts stored in Supabase Storage buckets.
- Supabase Storage provides automatic redundancy.

### Configuration
- Environment variables stored in Vercel/Supabase (not in git).
- `.env.example` in git documents the required vars.

## 2. Restore Procedure

### Database Restore (from daily backup)
1. Go to Supabase dashboard → Database → Backups.
2. Select the backup timestamp.
3. Click "Restore" — Supabase creates a new database instance from the backup.
4. Update `DATABASE_URL` to point to the restored instance.
5. Redeploy the application.
6. Verify data integrity.

### Point-in-Time Recovery
1. Contact Supabase support (or use dashboard if available).
2. Specify the target timestamp.
3. Supabase restores to a new instance.
4. Verify and switch over.

### Manual pg_dump Restore
```bash
# Take backup
pg_dump "$DATABASE_URL" > backup_$(date +%Y%m%d).sql

# Restore
psql "$DATABASE_URL" < backup_20260714.sql
```

## 3. Backup Verification

- **Weekly:** restore the latest backup to a staging database and run smoke tests.
- **Monthly:** verify PITR by restoring to a specific timestamp.
- **Quarterly:** full disaster recovery drill (restore everything from scratch).

## 4. Retention Policy

| Data | Retention | Notes |
|------|-----------|-------|
| Database backups | 7 days | Supabase automated |
| PITR | 7 days | Supabase Pro |
| Audit logs | 1 year | Per `Organization.retentionDays` |
| Screenshots | 90 days | Per org policy |
| Receipts | 7 years | Financial record retention |

## 5. Data Export

```bash
# Export all data for an organisation (GDPR / data portability)
bun run scripts/export-org.ts --orgId=org_xxx --output=/tmp/export.zip
```

Exports: students, payments, allocations, fee instances, audit logs, messages — as CSV + JSON.
