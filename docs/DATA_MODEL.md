# FeeMatch Ops — Data Model

**Date:** 2026-07-14
**Status:** Proposed (Checkpoint 1)
**Database:** PostgreSQL (Supabase managed)
**ORM:** Prisma 6

---

## 1. Financial Ownership Rules

1. **Every business record includes `organizationId`.** No query may access financial records without an organisation boundary.
2. **Money is stored as `Decimal` (PostgreSQL `NUMERIC(12,2)`)** — never `Float`. All arithmetic uses Prisma's `Decimal` type or integer paise internally.
3. **Every mutation writes an immutable `AuditEvent`.**
4. **Foreign keys enforce referential integrity.** No orphaned allocations or matches.
5. **Unique constraints prevent duplicates.** `(organizationId, utr)` for payments; `(organizationId, externalRef)` for imports; `(paymentId, feeInstanceId)` for allocations.
6. **Check constraints enforce positive money.** `amount >= 0`, `paidAmount >= 0`, etc.
7. **Row-Level Security (RLS)** policies on every tenant-owned table as defense-in-depth.
8. **Immutable external references** — `externalRef`, `utr`, `importBatchId` are never updated after creation (only superseded by reversal records).

---

## 2. Entity Relationship Overview

```
Organization ──┬── Branch ── Batch ── Student ── Guardian
               │                │
               │                ├── FeePlan
               │                └── FeeInstance ── PaymentAllocation ── Payment
               │                                                    │
               ├── User ── Membership ── Role ── Permission          ├── PaymentMatch ── MatchCandidate
               │                                                    │
               ├── PaymentSource ── WebhookEvent                     ├── PaymentEvidence (Screenshot)
               │                                                    │
               ├── PaymentImport ── ImportRow                       ├── StudentCredit
               │                                                    │
               ├── ReconciliationCase ── AutomationRun              ├── Refund / Reversal
               │                                                    │
               ├── MessageTemplate ── Message                       └── Receipt
               │
               ├── AuditEvent ── AutomationDecision
               │
               └── BackgroundJob
```

---

## 3. Core Entities

### 3.1 Organisation

| Field | Type | Notes |
|-------|------|-------|
| id | String (cuid) | PK |
| name | String | |
| city | String? | |
| currency | String | default 'INR' |
| timezone | String | default 'Asia/Kolkata' |
| contactPerson | String? | |
| isDemo | Boolean | default false |
| retentionDays | Int | default 365 |
| createdAt | DateTime | |
| updatedAt | DateTime | |

### 3.2 Branch

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK → Organization, indexed |
| name | String | |
| code | String | |
| active | Boolean | default true |

**Unique:** `(organizationId, code)`

### 3.3 User

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| email | String | unique |
| name | String | |
| passwordHash | String? | null if SSO/OAuth only |
| emailVerified | DateTime? | |
| lastLoginAt | DateTime? | |
| active | Boolean | default true |
| createdAt | DateTime | |
| updatedAt | DateTime | |

### 3.4 Membership

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK → Organization |
| userId | String | FK → User |
| role | Role | enum: owner, admin, finance_manager, operator, viewer, auditor |
| active | Boolean | default true |
| createdAt | DateTime | |
| updatedAt | DateTime | |

**Unique:** `(organizationId, userId)`

### 3.5 Role (enum)

```
owner          — full access incl. billing & deletion
admin          — manage org, members, settings
finance_manager — confirm matches, allocate, refund, import, post fees
operator       — confirm/reject matches, resolve exceptions
viewer         — view only, no financial changes
auditor        — view + export audit logs, no mutations
```

### 3.6 Permission (table)

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| role | Role | |
| action | String | e.g. 'view_payments', 'confirm_allocation', 'issue_refund' |

---

## 4. Student Entities

### 4.1 Student

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK, indexed |
| studentCode | String | |
| name | String | |
| branchId | String? | FK → Branch |
| batchId | String? | FK → Batch |
| active | Boolean | default true |
| openBalance | Decimal | default 0 — carried-forward balance |
| createdAt | DateTime | |
| updatedAt | DateTime | |

**Unique:** `(organizationId, studentCode)`

### 4.2 Guardian / StudentContact

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK |
| studentId | String | FK → Student |
| name | String | |
| phone | String | |
| relation | String | parent, guardian, self |
| isPrimary | Boolean | default false |

### 4.3 PayerAlias

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK |
| studentId | String | FK → Student |
| aliasName | String | |
| aliasPhone | String? | |
| source | String | bank, upi, gateway, manual |

---

## 5. Fee Ledger Entities

### 5.1 FeePlan

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK |
| name | String | |
| frequency | String | monthly, quarterly, one_time |
| amount | Decimal | |
| active | Boolean | default true |

### 5.2 FeeInstance

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK |
| studentId | String | FK → Student |
| feePlanId | String? | FK → FeePlan |
| branchId | String? | FK |
| batchId | String? | FK |
| description | String | e.g. "Monthly tuition — July" |
| amount | Decimal | gross charge |
| paidAmount | Decimal | default 0 — sum of allocations |
| discount | Decimal | default 0 |
| scholarship | Decimal | default 0 |
| waiver | Decimal | default 0 |
| lateFee | Decimal | default 0 |
| refundAmount | Decimal | default 0 |
| dueDate | DateTime | |
| status | String | due, partial, paid, overdue, waived, refunded |
| createdAt | DateTime | |
| updatedAt | DateTime | |

**Check constraints:** `amount >= 0`, `paidAmount >= 0`, `discount >= 0`, `waiver >= 0`, `scholarship >= 0`, `lateFee >= 0`, `refundAmount >= 0`

**Closing balance formula (enforced in service layer, not DB):**
```
closing = opening + amount + lateFee - discount - scholarship - waiver - paidAmount + refundAmount
```
Positive = outstanding. Negative = credit. Zero = settled.

---

## 6. Payment Entities

### 6.1 PaymentSource

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK |
| label | String | |
| type | String | bank, upi, gateway, manual |
| provider | String? | razorpay, cashfree, hdfc, etc. |
| webhookSecret | String? | encrypted at rest |
| active | Boolean | default true |

### 6.2 Payment

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK |
| sourceId | String? | FK → PaymentSource |
| type | String | bank, upi, gateway, manual, cash |
| amount | Decimal | |
| currency | String | default 'INR' |
| payerName | String? | |
| payerPhone | String? | |
| utr | String? | |
| reference | String? | |
| paidAt | DateTime | |
| receivedAt | DateTime? | |
| status | String | unmatched, matched, split, unresolved, duplicate, refund |
| bankTransactionId | String? | FK → BankTransaction |
| screenshotId | String? | FK → PaymentEvidence |
| gatewayEventId | String? | idempotency key for webhook events |
| importBatchId | String? | FK → PaymentImport |
| notes | String? | |
| duplicateFingerprint | String? | hash for duplicate detection |
| createdAt | DateTime | |
| updatedAt | DateTime | |

**Unique:** `(organizationId, utr)` where `utr IS NOT NULL`
**Index:** `(organizationId, status)`, `(organizationId, paidAt)`, `(organizationId, duplicateFingerprint)`

### 6.3 PaymentEvidence (Screenshot)

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK |
| fileName | String | |
| storagePath | String | Supabase Storage path |
| mimeType | String | |
| sizeBytes | Int | |
| uploadedBy | String? | FK → User |
| linkedPaymentId | String? | FK → Payment |
| status | String | uploaded, extracted, verified |
| createdAt | DateTime | |

### 6.4 PaymentImport

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK |
| type | String | students, fee_ledger, bank_statement, upi_export, manual_payment |
| fileName | String? | |
| status | String | preview, committed, rolled_back, error |
| totalRows | Int | |
| errorRows | Int | |
| committedRows | Int | |
| rollbackable | Boolean | default false |
| createdBy | String? | FK → User |
| createdAt | DateTime | |
| committedAt | DateTime? | |

### 6.5 ImportRow

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK |
| importId | String | FK → PaymentImport |
| rowIndex | Int | |
| rawData | String | original CSV/JSON line |
| mappedData | String? | JSON of mapped fields |
| status | String | valid, error, committed |
| errors | String? | JSON array of error messages |

---

## 7. Reconciliation Entities

### 7.1 ReconciliationCase

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK |
| paymentId | String | FK → Payment |
| status | String | open, matched, split, rejected, escalated |
| assignedTo | String? | FK → User |
| createdAt | DateTime | |
| resolvedAt | DateTime? | |

### 7.2 MatchCandidate

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK |
| paymentId | String | FK → Payment |
| studentId | String | FK → Student |
| score | Int | 0–99 |
| confidenceLevel | String | high, medium, low, conflicting |
| signals | String | JSON array of {rule, weight, detail, positive} |
| conflicts | String | JSON array of conflicting signals |
| explanation | String | human-readable |
| modelVersion | String | e.g. "rules-v1" |
| status | String | pending, confirmed, rejected, superseded |
| generatedAt | DateTime | |

### 7.3 PaymentMatch

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK |
| paymentId | String | FK → Payment |
| studentId | String | FK → Student |
| confirmedBy | String? | FK → User |
| confirmedRole | String | |
| confirmedAt | DateTime? | |
| status | String | pending, confirmed, rejected |
| note | String? | |

### 7.4 PaymentAllocation

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK |
| paymentId | String | FK → Payment |
| paymentMatchId | String? | FK → PaymentMatch |
| feeInstanceId | String | FK → FeeInstance |
| amount | Decimal | |
| createdAt | DateTime | |

**Unique:** `(paymentId, feeInstanceId)` — prevents double allocation to the same fee instance
**Check:** `amount > 0`

### 7.5 StudentCredit

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK |
| studentId | String | FK → Student |
| paymentId | String | FK → Payment |
| amount | Decimal | |
| consumedAmount | Decimal | default 0 |
| status | String | active, consumed, refunded |
| createdAt | DateTime | |

### 7.6 Refund

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK |
| paymentId | String | FK → Payment |
| allocationId | String? | FK → PaymentAllocation |
| amount | Decimal | |
| reason | String | |
| status | String | pending, processed, reversed |
| processedBy | String? | FK → User |
| processedAt | DateTime? | |

### 7.7 Reversal

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK |
| originalAllocationId | String | FK → PaymentAllocation |
| reversedBy | String | FK → User |
| amount | Decimal | |
| reason | String | |
| createdAt | DateTime | |

### 7.8 DuplicateReference

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK |
| paymentId | String | FK → Payment (the duplicate) |
| originalPaymentId | String | FK → Payment (the original) |
| fingerprint | String | hash that matched |
| detectedBy | String | matching_engine, manual, import |
| createdAt | DateTime | |

---

## 8. Communication Entities

### 8.1 MessageTemplate

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK |
| key | String | e.g. 'remaining', 'receipt', 'failed' |
| name | String | |
| body | String | with {{variables}} |
| category | String | reminder, receipt, follow_up |
| approved | Boolean | default false — requires approval |
| approvedBy | String? | FK → User |

### 8.2 Message

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK |
| studentId | String? | FK → Student |
| paymentId | String? | FK → Payment |
| templateKey | String | |
| body | String | rendered |
| deliveryState | String | queued, sent, delivered, failed, read |
| providerMessageId | String? | WhatsApp message ID |
| sentAt | DateTime? | |
| deliveredAt | DateTime? | |
| failureReason | String? | |

---

## 9. Receipt

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK |
| paymentId | String | FK → Payment |
| receiptNo | String | unique per org |
| pdfPath | String | Supabase Storage path |
| generatedBy | String? | FK → User |
| createdAt | DateTime | |

**Unique:** `(organizationId, receiptNo)`

---

## 10. Audit & Automation Entities

### 10.1 AuditEvent

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK |
| actorId | String? | FK → User (null for system) |
| actorName | String | |
| actorRole | String | |
| action | String | e.g. 'payment.match.confirm' |
| entityType | String | |
| entityId | String? | |
| before | String? | JSON (PII-redacted) |
| after | String? | JSON (PII-redacted) |
| ipAddress | String? | |
| correlationId | String? | request correlation ID |
| createdAt | DateTime | |

**Append-only:** No UPDATE or DELETE from application code. Only DB admin can archive.

### 10.2 AutomationRun

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK |
| agentName | String | ingestion, matching, reconciliation, exception_triage, communication, monitoring |
| version | String | |
| trigger | String | webhook, import, schedule, manual |
| inputRefs | String | JSON of input entity IDs |
| status | String | running, completed, failed, cancelled |
| startedAt | DateTime | |
| completedAt | DateTime? | |
| humanApprover | String? | FK → User (if approval required) |

### 10.3 AutomationDecision

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK |
| runId | String | FK → AutomationRun |
| decision | String | e.g. 'auto_match', 'manual_confirm', 'reject' |
| confidence | Decimal | |
| actionsAttempted | String | JSON |
| actionsCompleted | String | JSON |
| actionsRejected | String | JSON |
| errors | String? | JSON |
| createdAt | DateTime | |

### 10.4 BackgroundJob

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK |
| jobType | String | |
| status | String | queued, running, completed, failed, dead_letter |
| attempts | Int | default 0 |
| maxAttempts | Int | default 3 |
| nextRetryAt | DateTime? | |
| payload | String | JSON |
| result | String? | JSON |
| error | String? | |
| createdAt | DateTime | |
| updatedAt | DateTime | |

### 10.5 WebhookEvent

| Field | Type | Notes |
|-------|------|-------|
| id | String | PK |
| organizationId | String | FK |
| source | String | razorpay, cashfree |
| eventId | String | provider's event ID (idempotency key) |
| eventType | String | |
| signature | String | |
| payload | String | raw JSON (PII-redacted) |
| status | String | received, processed, duplicate, failed |
| processedAt | DateTime? | |
| createdAt | DateTime | |

**Unique:** `(organizationId, source, eventId)` — prevents duplicate webhook processing

---

## 11. Indexes

| Table | Index |
|-------|-------|
| Payment | `(organizationId, status)`, `(organizationId, paidAt)`, `(organizationId, utr)`, `(organizationId, duplicateFingerprint)` |
| FeeInstance | `(organizationId, studentId)`, `(organizationId, status)`, `(organizationId, dueDate)` |
| PaymentAllocation | `(organizationId, paymentId)`, `(organizationId, feeInstanceId)` |
| MatchCandidate | `(organizationId, paymentId, status)` |
| AuditEvent | `(organizationId, createdAt)`, `(organizationId, entityType, entityId)` |
| Message | `(organizationId, deliveryState)`, `(organizationId, studentId)` |
| ImportRow | `(organizationId, importId)` |
| BackgroundJob | `(organizationId, status, nextRetryAt)` |

---

## 12. RLS Policy Pattern

Every tenant-owned table gets:

```sql
ALTER TABLE "Payment" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "tenant_isolation_payment" ON "Payment"
  USING (organization_id = current_setting('app.current_org_id')::text);
```

The application sets `app.current_org_id` per request via `SET LOCAL` inside a transaction.
