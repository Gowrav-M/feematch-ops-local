# Checkpoint 4A — Canonical Payment Format

The `CanonicalPaymentRecord` is the single normalized representation that
every ingestion adapter produces. All money values are Prisma Decimal
(never JavaScript Float). Dates are normalized to UTC while preserving the
original source value as a string.

## Fields

| Field | Type | Source | Notes |
|-------|------|--------|-------|
| `organizationId` | string | FinancialContext | NEVER trusted from client |
| `branchId` | string \| null | mapping | Optional |
| `paymentSourceId` | string \| null | import record | Links to PaymentSource |
| `externalReference` | string \| null | mapping | Bank/gateway reference |
| `utr` | string \| null | mapping | UTR (UPI/NEFT/RTGS/IMPS) |
| `payerName` | string \| null | mapping | Title-cased |
| `payerPhone` | string \| null | mapping | Normalized to 10-digit |
| `amount` | Decimal | mapping | Always Decimal, never Float |
| `currency` | string | default 'INR' | Must be in SUPPORTED_CURRENCIES |
| `receivedAt` | Date | mapping | UTC, day-level for fingerprinting |
| `originalReceivedAt` | string \| null | raw | Preserved for audit |
| `sourceAccount` | string \| null | mapping | Account number / UPI ID |
| `description` | string \| null | mapping | Narration / remarks |
| `rawSourceIdentifier` | string | adapter | 'csv' / 'xlsx' / etc. |
| `importId` | string \| null | DB | Set when saved to PaymentImportRow |
| `importRowId` | string \| null | DB | Set when saved to PaymentImportRow |
| `evidenceId` | string \| null | DB | Linked evidence file |
| `verificationState` | VerificationState | pipeline | 'pending' → 'valid' / 'invalid' / 'duplicate' |
| `duplicateFingerprint` | string \| null | pipeline | SHA-256 hash |
| `originalRowNumber` | number | adapter | 1-based row number in source file |
| `normalizationWarnings` | string[] | adapter | Warnings from normalization |

## Security

- `organizationId` is NEVER trusted from the client. It is always set from
  the authenticated `FinancialContext` / `OrganisationContext`.
- All money values use Prisma `Decimal` — never JavaScript Float.
- Dates are normalized to UTC while preserving the original source string.
- `verificationState` transitions: `pending` → `valid` / `invalid` / `duplicate`
