# Checkpoint 4A — Architecture

## Overview

Checkpoint 4A adds a **Production Payment Ingestion Pipeline** that ingests
payment data from files (CSV, XLSX) and manual sources, normalizes every
record into one canonical format, previews errors and duplicates before
commit, and safely creates payments through the approved Checkpoint 3
financial service layer.

## Pipeline stages

```
1. Upload  → verifyImportFile (size, MIME, magic bytes, macro rejection, ...)
2. Parse   → CSV/XLSX adapter → ParsedFile (headers + raw rows)
3. Map     → suggestMapping (header aliases → canonical fields)
4. Normalize → normalizeRow → CanonicalPaymentRecord
5. Validate → validateRecord → ValidationResult (issues + severity)
6. Detect dups → classifyDuplicate → DuplicateMatch (exact/probable/possible/none)
7. Preview  → save rows + issues + candidates to DB (NO payments created)
8. Commit   → commitImport → createPayment (Checkpoint 3) per valid row
9. Rollback → rollbackImport (only if no dependent financial events)
```

## Files

### Canonical model (`src/lib/ingestion/`)

| File | Purpose |
|------|---------|
| `canonical.ts` | `CanonicalPaymentRecord` interface, `SourceType`, `CanonicalField`, `ColumnMapping`, `createEmptyRecord()` |
| `adapter.ts` | `PaymentIngestionAdapter` interface, `RawRow`, `ParsedFile`, `ValidationResult`, `ValidationIssue` |
| `column-mapping.ts` | `COLUMN_ALIASES` for 9 canonical fields, `suggestMapping()` |
| `normalization.ts` | `normalizeAmount`, `normalizeDate`, `normalizePhone`, `normalizePayerName`, `normalizeUtr`, `normalizeWhitespace` |
| `validation.ts` | `validateRecord()` — checks amount, currency, reference, phone, date |
| `duplicate-detection.ts` | `computeFingerprint()`, `classifyDuplicate()` |
| `file-security.ts` | `verifyImportFile()`, `hasCsvFormulaInjection()`, `escapeCsvFormulaInjection()`, `checkDecompressionRatio()` |
| `csv-adapter.ts` | CSV adapter with custom state-machine parser |
| `xlsx-adapter.ts` | XLSX adapter using ExcelJS |
| `registry.ts` | `getAdapterForFile()`, `getAdapterForSource()`, manual adapters |
| `commit.ts` | `commitImport()` — calls Checkpoint 3 `createPayment` |
| `rollback.ts` | `checkRollbackEligibility()`, `rollbackImport()` |
| `error-report.ts` | `generateErrorReport()` — formula-injection-escaped CSV |
| `index.ts` | Barrel export |

### API routes (`src/app/api/payment-imports/`)

| Route | Method | Permission | Purpose |
|-------|--------|------------|---------|
| `/api/payment-imports` | GET | `payments.view` | List imports |
| `/api/payment-imports` | POST | `payments.import` | Create import (manual entry) |
| `/api/payment-imports/upload` | POST | `payments.import` | Upload file + create import |
| `/api/payment-imports/[id]` | GET | `payments.view` | View import status |
| `/api/payment-imports/[id]/preview` | POST | `payments.import` | Parse + normalize + validate + detect duplicates |
| `/api/payment-imports/[id]/commit` | POST | `payments.import` | Commit selected rows via `createPayment` |
| `/api/payment-imports/[id]/error-report` | GET | `payments.view` | Download CSV error report |
| `/api/payment-imports/[id]/rollback` | GET | `payments.import` | Check rollback eligibility |
| `/api/payment-imports/[id]/rollback` | POST | `payments.import` | Roll back eligible import |

### Tests (`src/__tests__/ingestion/`)

| File | Tests | Purpose |
|------|-------|---------|
| `test-harness.ts` | — | Embedded PostgreSQL 18, fixtures, CSV/XLSX buffer helpers |
| `ingestion-integration.test.ts` | 39 | All required functional + security scenarios |

## Database

### Checkpoint 4A tables

- `PaymentImport` — top-level import job with source type, safe stored filename, status, counters
- `PaymentImportRow` — per-row original + normalized data, validation/duplicate/commit status
- `PaymentEvidence` — evidence files linked to an import
- `ImportColumnMapping` — reusable column mappings per org + source type
- `ImportValidationIssue` — per-row validation issues for the error report
- `DuplicateCandidate` — duplicate detection results with fingerprint + classification

### Migration

`20260725010000_checkpoint4a_ingestion_schema` — adds all 6 tables with indexes and foreign keys.

## Checkpoint 3 preservation

All Checkpoint 3 financial service layer code is preserved unchanged. The
ingestion pipeline calls `createPayment` for each committed row, using
deterministic idempotency keys (`import:ID:row:N`) so repeated commit
requests create no duplicate payments.
