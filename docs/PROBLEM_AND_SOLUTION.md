# Problem and Solution

## The Problem

Indian coaching institutes (JEE/NEET/CA/Foundation coaching) collect fees through multiple channels:

1. **Bank transfers** (NEFT/RTGS/IMPS) — payer name may be the student's parent, often without a student code reference
2. **UPI payments** — payer handle may not match the student's registered phone
3. **Payment gateways** (Razorpay, Cashfree) — structured but separate from bank statements
4. **Cash** — manual entry with no digital trail
5. **Cheques** — manual processing with delayed clearing

### Current workflow (before FeeMatch Ops)

```
Payment arrives → Staff checks bank statement → Manually searches student list
→ Tries to match by name/amount → Opens Excel → Updates fee status → Sends WhatsApp receipt
```

### Pain points

| Problem | Impact |
|---------|--------|
| **Unallocated payments** | ₹50,000–₹5,00,000 sitting unallocated per month per institute |
| **Duplicate payments** | Not detected until parents demand refunds |
| **No audit trail** | Financial decisions are invisible — no who/what/when |
| **Excel-only reconciliation** | 10+ hours/month of manual work, error-prone |
| **Multi-branch blindness** | Branch managers can't see their own payment status |
| **No permission control** | Anyone with Excel access can change financial records |
| **Receipt delays** | Parents wait days for payment confirmation |

## The Solution

FeeMatch Ops replaces the manual Excel + WhatsApp workflow with a structured, audited, multi-tenant SaaS:

### 1. Payment Ingestion (Checkpoint 4A)
- Import CSV/XLSX bank statements and gateway exports
- Automatic column mapping (UTR, amount, date, payer name)
- Indian number formatting (₹1,23,456.78)
- Duplicate detection before commit
- Preview-before-commit workflow

### 2. Deterministic Matching (Checkpoint 4B)
- Versioned, explainable matching rules (no AI black box)
- Confidence bands: verified / high / medium / low / conflicting
- Evidence-based: every candidate shows WHY it matched
- Staff confirm or reject — no automatic allocation
- Previous payer relationships boost known payers

### 3. Financial Transaction Engine (Checkpoint 3)
- Atomic, idempotent financial commands
- Row-level locking for concurrent safety
- Immutable audit trail for every financial event
- Full reversal support (never deletes history)
- Student credit tracking with auditable consumption

### 4. Multi-Tenant Security (Checkpoint 2)
- Organization-scoped data isolation
- 6-role × 20-permission matrix
- Server-side enforcement on every route
- No client-trusted organization IDs
- File upload security (magic bytes, formula injection, decompression bombs)

### 5. Reconciliation Workflow
- Sequential mobile workflow for field staff
- Desktop split-view for office staff
- Keyboard shortcuts (C=confirm, R=reject, S=split)
- Source-of-truth badges (gateway verified, bank verified, screenshot only)

## What FeeMatch Ops Does NOT Replace

- **Bank accounts** — FeeMatch Ops reads bank statements, it doesn't replace the bank
- **UPI QR codes** — FeeMatch Ops imports UPI export files, it doesn't generate QR codes
- **ERP systems** — FeeMatch Ops focuses on fee reconciliation, not attendance or grades
- **WhatsApp** — Receipts are generated as printable HTML; WhatsApp delivery is a future feature

## Target Users

- **Owner/Admin**: Full visibility, manage users, configure sources
- **Finance Manager**: Import payments, reconcile, issue refunds, generate receipts
- **Operator**: Reconcile payments, confirm matches, generate receipts
- **Viewer**: Read-only access to payments, students, and reports
- **Auditor**: Read-only access plus audit log visibility

## Business Model (Future)

- Free tier: up to 50 students
- Pro tier: ₹2,000/month per branch (unlimited students)
- Enterprise: custom pricing (on-premise, SSO, custom integrations)

## Competitive Advantage

Unlike generic accounting software (Tally, Zoho Books), FeeMatch Ops is:
- **Purpose-built** for coaching institute fee collection
- **Indian-first**: UPI, NEFT, IMPS, Indian number formatting, Indian phone normalization
- **Reconciliation-focused**: not general accounting — just fee reconciliation
- **Deterministic**: no AI black box — every match is explainable and auditable
- **Open source**: MIT licensed, self-hostable, no vendor lock-in
