# Checkpoint 4A — Import Commit and Rollback

## Two-step workflow

### Step 1: Preview

`POST /api/payment-imports/[id]/preview`

- Parses the file into raw rows
- Normalizes each row into a `CanonicalPaymentRecord`
- Validates each record
- Detects duplicates against existing payments
- Saves rows + issues + duplicate candidates to the database
- Updates import counters (totalRows, validRows, invalidRows, duplicateRows, totalAmount, validAmount, invalidAmount, duplicateAmount)
- **Does NOT create any Payment records**

### Step 2: Commit

`POST /api/payment-imports/[id]/commit`

- Calls Checkpoint 3 `createPayment` for each valid, approved row
- Uses deterministic idempotency keys: `import:{importId}:row:{rowNumber}`
- Updates each `PaymentImportRow` with `resultingPaymentId` and `commitStatus='committed'`
- Updates import counters (`committedRows`, `committedAmount`)
- Duplicate rows remain uncommitted unless explicitly overridden

## Commit modes

### Partial (default)
- Valid rows commit
- Invalid rows remain uncommitted
- Committed rows are NOT rolled back if an unrelated row fails
- Failed rows are visible in the error report

### All-or-nothing
- If any row fails, all committed rows in this batch are rolled back
- The import status is set to 'failed'
- No payments are left in a partial state

## Idempotency

- Each row has a deterministic idempotency key: `import:{importId}:row:{rowNumber}`
- Re-committing the same row creates no duplicate payment (the `createPayment`
  command's idempotency layer returns the original payment ID)
- Already-committed rows are skipped on re-commit

## Rollback

### Eligibility

An import can be rolled back ONLY when none of its committed payments have:
- Allocations (the payment has been matched to a student/fee instance)
- Credits (a student credit was created from the payment)
- Refunds (a refund was issued against the payment)
- Receipts (a receipt was generated for the payment)
- Any other dependent financial event

`GET /api/payment-imports/[id]/rollback` checks eligibility and returns
the reasons if not eligible.

### Execution

`POST /api/payment-imports/[id]/rollback` with `{ reason: string }`:
- Verifies eligibility
- Marks each committed payment as `status='rolled_back'` (NEVER deletes)
- Marks each committed row as `commitStatus='skipped'`
- Marks the import as `status='rolled_back'`, `rollbackable=false`
- Writes an audit event with actor, reason, affected payments, affected rows

### What rollback does NOT do

- Does NOT delete committed financial history (payments are preserved with `rolled_back` status)
- Does NOT delete the import or its rows (they're preserved for audit)
- Does NOT reverse allocations/refunds/credits (the eligibility check prevents this)

## Error report

`GET /api/payment-imports/[id]/error-report` generates a CSV with:
- Row number
- Payment reference
- Normalized amount
- Error code
- Human-readable error message
- Recommended correction
- Severity

The CSV is formula-injection escaped: cell values starting with `=`, `+`,
`-`, or `@` are prefixed with a single quote to prevent spreadsheet formula
injection.
