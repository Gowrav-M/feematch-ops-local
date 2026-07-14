# FeeMatch Ops — Agentic Workflows

**Date:** 2026-07-14
**Status:** Proposed (Checkpoint 1)
**Principle:** Agents are durable workflows with explicit policies, not chatbots. No irreversible financial action without a policy + complete audit record.

---

## 1. Design Principles

1. **Agents are durable workflows**, not autonomous chatbots. They run on a job queue (Inngest) with retries, dead-letter handling, and observability.
2. **Every agent run is recorded** in `AutomationRun` + `AutomationDecision` tables with full input/output/decision traceability.
3. **No agent performs an irreversible financial action without an explicit policy.** Auto-match is disabled by default for new organisations.
4. **Every automatic decision is reversible** and audit-logged. A human can undo any agent action.
5. **Conflicting evidence is never auto-matched.** If signals conflict, the payment stays in the queue for manual review.
6. **No OS cron jobs for critical workflows.** Use Inngest (or equivalent) with idempotency, retries, exponential backoff, dead-letter handling, concurrency control, and observability.

---

## 2. Agent Overview

| # | Agent | Trigger | Financial Action? | Default Automation |
|---|-------|---------|-------------------|-------------------|
| 1 | Ingestion | Webhook, import, screenshot | No (normalizes only) | Fully automatic |
| 2 | Matching | New payment, manual retry | No (suggests only) | Fully automatic |
| 3 | Reconciliation | Match candidate ready | Yes (allocates) | **Disabled by default** |
| 4 | Exception Triage | Schedule (hourly), new exception | No (prioritizes) | Fully automatic |
| 5 | Communication | Schedule, manual, event | No (drafts only) | Drafts require approval |
| 6 | Monitoring | Schedule (5-min), event | No (alerts) | Fully automatic |

---

## 3. Agent Specifications

### 3.1 Ingestion Agent

**Purpose:** Watches configured import and webhook sources, normalizes incoming payment records into the unified `Payment` model.

**Triggers:**
- Webhook received (Razorpay, Cashfree)
- Import committed (CSV, XLSX, bank statement, UPI export)
- Screenshot uploaded (VLM extraction)
- Manual payment entry

**Responsibilities:**
- Normalize raw payload into `Payment` fields (UTR, amount, payer name, phone, date, source)
- Detect malformed data → create `Exception` with `type: 'malformed_data'`
- Generate `duplicateFingerprint` hash for duplicate detection
- Check for existing payment with same UTR → create `DuplicateReference` if found
- Set `verificationState` based on source (webhook = verified, import = unverified, screenshot = evidence_only)
- **Never allocates money** — only creates the `Payment` record

**Outputs:**
- `Payment` record (status: `unmatched`)
- `DuplicateReference` if duplicate detected
- `Exception` if malformed

**Run record:**
```
agentName: ingestion
trigger: webhook.razorpay | import.commit | screenshot.upload
inputRefs: { webhookEventId, importId, screenshotId }
decisions: [{ decision: 'normalize', confidence: 1.0 }, { decision: 'duplicate_detected', confidence: 0.99 }]
actionsAttempted: ['create_payment']
actionsCompleted: ['create_payment']
actionsRejected: []
errors: []
```

---

### 3.2 Matching Agent

**Purpose:** Runs the deterministic matching engine to generate ranked, explainable match candidates.

**Triggers:**
- New `Payment` created (event from Ingestion Agent)
- Manual "Re-run matching" button
- Schedule (hourly sweep of unmatched payments older than 1 hour)

**Responsibilities:**
- Load the payment + all students in the org (paginated, not capped at 500)
- Run the 10-rule deterministic scoring engine
- Store each signal separately in `MatchCandidate.signals` (not just a final percentage)
- Classify confidence level: high (≥80), medium (60–79), low (<60), conflicting (any conflict signal)
- Apply the organisation's confidence policy
- **Never overrides conflicting evidence** — conflicting candidates stay at `status: 'pending'` with `confidenceLevel: 'conflicting'`

**Confidence Policy (configurable per org):**
| Score | No conflicts | With conflicts |
|-------|-------------|----------------|
| ≥98% | Eligible for auto-match (if org policy enables) | Manual review |
| 80–97% | Manual confirmation required | Manual review |
| <80% | Unresolved | Manual review |
| Any | — | Never auto-match |

**Auto-match is disabled by default** for new organisations. Must be explicitly enabled by an admin in Settings.

**Outputs:**
- `MatchCandidate` records (top 6, with signals + explanation)
- `ReconciliationCase` opened for the payment

**Run record:**
```
agentName: matching
trigger: payment.created | manual.retry | schedule.hourly
inputRefs: { paymentId }
decisions: [
  { decision: 'candidate_generated', studentId, score, confidenceLevel, signals: [...] },
  { decision: 'auto_match_eligible', studentId, score: 99, policyEnabled: true },
  { decision: 'conflict_detected', studentId, conflicts: [...] }
]
actionsAttempted: ['generate_candidates']
actionsCompleted: ['generate_candidates']
actionsRejected: ['auto_match_blocked_by_conflict']
```

---

### 3.3 Reconciliation Agent

**Purpose:** Auto-confirms matches and allocates payments only when the org's policy explicitly permits it.

**Triggers:**
- Match candidate with `confidenceLevel: 'high'` and `score >= autoMatchThreshold` (if org policy enables auto-match)
- Manual "Confirm" button (human-in-the-loop)
- Schedule (sweep of high-confidence candidates every 15 minutes, if auto-match enabled)

**Responsibilities:**
- Verify the candidate is still valid (payment not already matched, student still active)
- Verify no conflicting signals
- Verify the org's auto-match policy is enabled
- Call the Financial Transaction Service Layer: `allocatePayment(ctx, paymentId, studentId, feeInstanceId, amount)`
- Preserve remaining amounts as `StudentCredit` if overpayment
- Create `AuditEvent` for every step
- **If any check fails, the payment stays in the queue** — no partial action

**Policy enforcement:**
- If `org.autoMatchEnabled === false` → never auto-match, always require manual confirmation
- If `candidate.confidenceLevel === 'conflicting'` → never auto-match
- If `candidate.score < org.autoMatchThreshold` → never auto-match
- If `payment.amount > org.autoMatchMaxAmount` → require manual confirmation (large payments always need a human)

**Outputs:**
- `PaymentMatch` (status: `confirmed`)
- `PaymentAllocation` (one or more)
- `StudentCredit` (if overpayment)
- `FeeInstance.paidAmount` updated
- `Payment.status` → `matched` or `split`
- `AuditEvent` with full before/after

**Run record:**
```
agentName: reconciliation
trigger: candidate.high_confidence | manual.confirm | schedule.15min
inputRefs: { paymentId, candidateId, studentId }
decisions: [
  { decision: 'policy_check', autoMatchEnabled: true, threshold: 98, score: 99 },
  { decision: 'conflict_check', hasConflicts: false },
  { decision: 'allocate', feeInstanceId, amount },
  { decision: 'credit_created', creditAmount: 1500 }
]
actionsAttempted: ['allocate_payment', 'create_credit']
actionsCompleted: ['allocate_payment', 'create_credit']
actionsRejected: []
humanApprover: null (auto) | userId (manual)
```

---

### 3.4 Exception Triage Agent

**Purpose:** Prioritizes exceptions so staff can focus on the most impactful items first.

**Triggers:**
- Schedule (hourly)
- New `Exception` created

**Responsibilities:**
- Load all open exceptions for the org
- Score each exception by priority:
  - **Critical:** duplicate detected, high-value payment (>₹50,000), webhook failure
  - **High:** unmatched payment older than 7 days, financial-invariant violation
  - **Medium:** unmatched payment older than 3 days, malformed import row
  - **Low:** general queue items
- Group similar failures (e.g., same UTR pattern, same error message)
- Suggest the next staff action (e.g., "Request info from payer", "Mark as duplicate", "Manual match")
- **Does not resolve exceptions** — only prioritizes and suggests

**Outputs:**
- `Exception.priority` field updated
- `Exception.suggestedAction` updated
- `AutomationDecision` with priority scores

---

### 3.5 Communication Agent

**Purpose:** Drafts reminders, receipts, and follow-up messages using approved templates.

**Triggers:**
- Schedule (daily 9 AM IST for reminders)
- Payment matched (receipt)
- Payment failed/overdue (follow-up)
- Manual "Send reminder" button

**Responsibilities:**
- Check consent before sending (`Consent.status` must not be `denied` or `opted_out`)
- Render template with `{{variable}}` substitution
- Create `Message` with `deliveryState: 'queued'`
- Send via WhatsApp Cloud API (real delivery, not `setTimeout`)
- Update `deliveryState` based on provider response
- **Requires approval unless the org enables a specific automation rule** (e.g., "Auto-send receipts for confirmed payments")

**Policy:**
- Receipts: auto-send if org policy enables (default: off)
- Reminders: always require manual approval or scheduled rule
- Follow-ups: always require manual approval

**Outputs:**
- `Message` record
- `AuditEvent` for send/blocked

---

### 3.6 Monitoring Agent

**Purpose:** Detects operational anomalies and creates alerts.

**Triggers:**
- Schedule (every 5 minutes)
- Webhook failure event
- Job failure event

**Responsibilities:**
- Detect failed imports (status: `error` in `PaymentImport`)
- Detect webhook failures (signature mismatch, processing error)
- Detect financial-invariant violations (sum check fails)
- Detect queue backlogs (unmatched payments > threshold)
- Detect unusual duplicate rates (duplicates per hour > threshold)
- Create operational alerts (Slack/email/in-app notification)
- **Does not fix problems** — only alerts

**Outputs:**
- `Exception` with `type: 'operational_alert'`
- Notification to org admins
- `AutomationDecision` with alert details

---

## 4. Durable Job Queue

### Platform: Inngest

**Why Inngest:**
- Durable (survives process restarts)
- Retries with exponential backoff
- Dead-letter queue
- Concurrency control per org
- Observability dashboard
- No OS cron required
- Works with Next.js App Router (edge or node runtime)

### Job Registration

```typescript
// src/inngest/functions.ts
import { inngest } from '@/lib/inngest'

export const ingestionAgent = inngest.createFunction(
  { id: 'ingestion-agent', retries: 3 },
  { event: 'payment.created' },
  async ({ event, step }) => {
    const paymentId = event.data.paymentId
    await step.run('normalize', () => normalizePayment(paymentId))
    await step.run('detect-duplicate', () => detectDuplicate(paymentId))
    await step.run('trigger-matching', () => inngest.send({ name: 'matching.run', data: { paymentId } }))
  }
)

export const matchingAgent = inngest.createFunction(
  { id: 'matching-agent', retries: 3 },
  { event: 'matching.run' },
  async ({ event, step }) => {
    const candidates = await step.run('generate-candidates', () => generateCandidates(event.data.paymentId))
    await step.run('persist-candidates', () => persistCandidates(event.data.paymentId, candidates))
    if (candidates[0]?.score >= 98 && org.autoMatchEnabled) {
      await step.run('trigger-reconciliation', () => inngest.send({ name: 'reconciliation.run', data: { paymentId, candidateId: candidates[0].id } }))
    }
  }
)
```

### Scheduled Jobs

| Job | Schedule | Agent |
|-----|----------|-------|
| Overdue fee check | Daily 6 AM IST | Monitoring |
| WhatsApp reminder queue | Daily 9 AM IST | Communication |
| Daily summary | Daily 6 PM IST | Monitoring |
| Webhook retry | Every 5 min | Ingestion |
| Retention cleanup | Weekly | Monitoring |
| Exception triage | Hourly | Exception Triage |
| Matching sweep | Hourly | Matching |
| Reconciliation sweep | Every 15 min (if auto-match enabled) | Reconciliation |
| Queue backlog check | Every 5 min | Monitoring |

---

## 5. AutomationRun Record (per agent execution)

Every agent run records:

| Field | Example |
|-------|---------|
| `organizationId` | `org_abc123` |
| `agentName` | `reconciliation` |
| `version` | `rules-v1` |
| `trigger` | `candidate.high_confidence` |
| `inputRefs` | `{ paymentId, candidateId, studentId }` |
| `status` | `completed` |
| `decisions` | JSON array of every decision made |
| `actionsAttempted` | `['allocate_payment', 'create_credit']` |
| `actionsCompleted` | `['allocate_payment', 'create_credit']` |
| `actionsRejected` | `['auto_match_blocked_by_conflict']` |
| `errors` | `[]` |
| `startedAt` | `2026-07-14T10:00:00Z` |
| `completedAt` | `2026-07-14T10:00:02Z` |
| `humanApprover` | `null` (auto) or `userId` (manual) |

---

## 6. Reversibility

Every agent action is reversible:

| Agent Action | Reversal |
|-------------|----------|
| Auto-match | `POST /api/payments/{id}/undo-match` (within 5-min window) or manual reversal |
| Allocation | `reverseAllocation` service command (creates `Reversal` record) |
| Credit creation | `consumeStudentCredit` or `reverseAllocation` |
| Message sent | Cannot un-send, but can send a correction message |
| Exception created | Resolve via `PATCH /api/exceptions/{id}` |

All reversals are audit-logged with the original `AutomationRun` reference.

---

## 7. Guard Rails

1. **Auto-match is disabled by default** for new organisations. Must be explicitly enabled by an admin.
2. **Auto-match never fires on conflicting evidence.**
3. **Large payments** (> org's `autoMatchMaxAmount`, default ₹50,000) always require manual confirmation.
4. **Rate limit** on agent actions: max 100 allocations per org per hour (configurable).
5. **Circuit breaker:** if an agent fails 5 times in a row, it pauses and alerts the org admin.
6. **Human override:** any agent action can be overridden by a human with the `finance_manager` role or above.
7. **No agent can delete data.** Agents create records; deletions are manual admin actions with audit logs.
