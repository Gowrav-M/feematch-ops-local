# FeeMatch Ops — Incident Runbook

**Date:** 2026-07-14
**Status:** Outline (to be completed in Checkpoint 7)

---

## 1. Incident Severity Levels

| Level | Description | Response Time |
|-------|-------------|---------------|
| SEV-1 | Financial data corruption, data loss, security breach | Immediate |
| SEV-2 | Service outage, webhook failures, all messages failing | < 15 min |
| SEV-3 | Partial degradation, slow queries, some features broken | < 1 hour |
| SEV-4 | Minor bugs, cosmetic issues | Next business day |

## 2. Incident Response Steps

1. **Acknowledge** — acknowledge the alert in the monitoring channel.
2. **Assess** — determine severity level.
3. **Communicate** — notify stakeholders (Slack #incidents).
4. **Investigate** — check Sentry, Inngest dashboard, Supabase logs.
5. **Mitigate** — roll back deployment, disable feature flag, restart service.
6. **Resolve** — fix root cause, deploy fix.
7. **Post-mortem** — document timeline, root cause, prevention measures.

## 3. Common Incidents

### 3.1 Financial Invariant Violation
- **Symptom:** `Total allocated + credit + unmatched ≠ total payments`
- **Action:** Freeze all financial mutations. Run `scripts/check-invariant.ts`. Identify the divergence. Restore from backup if corruption is widespread.

### 3.2 Webhook Failure
- **Symptom:** Webhooks returning 500 or signature mismatch spike
- **Action:** Check `WebhookEvent` table for failed events. Verify webhook secret. Replay failed events from provider dashboard.

### 3.3 Database Connection Exhaustion
- **Symptom:** API returning 500 with connection timeout
- **Action:** Check Supabase dashboard for connection pool. Restart app. Increase pool size if needed.

### 3.4 Job Queue Backlog
- **Symptom:** Inngest dashboard shows growing queue
- **Action:** Check for failed jobs. Increase concurrency. Investigate root cause of slowness.

## 4. Escalation

| Role | Contact |
|------|---------|
| On-call engineer | (to be configured) |
| Engineering lead | (to be configured) |
| Security officer | (to be configured) |

## 5. Communication Templates

### Internal (Slack)
```
🚨 [SEV-X] {title}
Status: Investigating
Impact: {description}
Link: {Sentry/dashboard URL}
```

### External (if customer-facing)
```
We are investigating an issue with {feature}. We will provide an update by {time}.
```
