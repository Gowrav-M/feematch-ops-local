# Checkpoint 4A — Baseline

**Recovery start**: 2026-07-24
**Branch**: `checkpoint-4a-payment-ingestion`
**Starting commit**: `56207748ac2d3cd7bd2af33401f32fef348c1bfd` (Checkpoint 3 final)

## Goal

Build a production payment ingestion pipeline that:
- ingests payment data from CSV, XLSX, bank-statement exports, payment-gateway
  exports, UPI exports, and manual entry
- normalizes every record into one canonical payment format
- previews errors and duplicates before commit
- safely creates payments through the approved Checkpoint 3 financial service
  layer (`createPayment`)
- supports two-step workflow: parse+preview, then explicit commit
- detects duplicates with deterministic fingerprints
- supports transactional commit with deterministic idempotency keys
- supports controlled partial success and optional all-or-nothing mode
- supports rollback (only when no dependent financial events exist)
- generates safe CSV error reports (formula-injection escaped)

## Starting state (verified)

- **Branch**: `checkpoint-4a-payment-ingestion` (created from `main`)
- **Working tree**: clean
- **Checkpoint 3 final commit**: `56207748ac2d3cd7bd2af33401f32fef348c1bfd`
- **Existing financial service layer**: `src/lib/financial/` (13 commands, frozen)
- **Existing tests**: 104 pass (62 Checkpoint 2 + 36 financial integration + 6 concurrency)
- **Ledger tests**: 10/10 pass
- **Database**: PostgreSQL 18 (embedded via `embedded-postgres` npm) on port 5433 (dev) + port 5434 (test)
- **Migrations applied**: 6 (4 from Checkpoint 2 + 2 from Checkpoint 3)

## What already exists at the baseline

### Existing Import models (preserved, NOT modified)

The existing `Import` and `ImportRow` models are used for the generic imports
centre (students, fee_ledger, bank_statement, upi_export, manual_payment).
Checkpoint 4A will NOT modify these — instead it will add NEW models
specifically for the payment ingestion pipeline:

- `PaymentImport` — new model (replaces generic `Import` for payment ingestion)
- `PaymentImportRow` — new model (replaces generic `ImportRow` for payments)
- `PaymentEvidence` — new model for evidence files
- `ImportColumnMapping` — new model for reusable column mappings
- `ImportValidationIssue` — new model for per-row validation issues
- `DuplicateCandidate` — new model for duplicate detection results

### Checkpoint 2 upload security (preserved)

- `src/app/api/screenshots/route.ts` — file size limit, MIME whitelist, magic
  byte verification, UUID filenames, path-traversal rejection
- Checkpoint 4A will reuse these patterns for import file uploads

### Checkpoint 3 financial service layer (preserved, frozen)

- `src/lib/financial/create-payment.ts` — `createPayment` command
- `src/lib/financial/index.ts` — barrel export
- Checkpoint 4A will call `createPayment` for each committed row

## Plan

Eight milestone commits will be made in this order:

1. `checkpoint4a: ingestion schema and migration` — add PaymentImport, PaymentImportRow, PaymentEvidence, ImportColumnMapping, ImportValidationIssue, DuplicateCandidate models + migration
2. `checkpoint4a: canonical normalization model` — `CanonicalPaymentRecord` type, `PaymentIngestionAdapter` interface
3. `checkpoint4a: csv and xlsx parsers` — CSV + XLSX adapters with file security
4. `checkpoint4a: preview validation and duplicate detection` — normalization, validation, duplicate fingerprinting
5. `checkpoint4a: transactional import commit` — commit via `createPayment` with idempotency keys, partial success, all-or-nothing mode, rollback
6. `checkpoint4a: ingestion api integration` — API routes for create/upload/preview/commit/status/error-report/rollback
7. `checkpoint4a: postgres and security tests` — integration tests + security tests
8. `checkpoint4a: documentation and compact artifact` — 9 docs + run all checks + ZIP

## Constraints

- Checkpoint 3 financial transaction engine is frozen — do not modify unless an
  actual integration defect blocks ingestion.
- No UI redesign.
- No AI agents, Inngest, WhatsApp, deployment, or automatic matching.
- No cron jobs or recurring tasks.
- All money arithmetic uses Prisma `Decimal` — never JavaScript Float.
- Every committed payment runs through `createPayment` inside `prisma.$transaction`.
- Deterministic idempotency keys per source row.
- File security preserved from Checkpoint 2 (size, MIME, magic bytes, path
  traversal, formula injection, macro rejection, decompression-bomb protection).
