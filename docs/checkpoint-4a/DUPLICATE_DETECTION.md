# Checkpoint 4A — Duplicate Detection

## Fingerprint

The fingerprint is a deterministic SHA-256 hash of:

```
organizationId | paymentSourceId | (utr ?? externalReference ?? 'no-ref') | amount.toFixed(2) | receivedAt.toISOString().slice(0,10) | (sourceAccount ?? 'unknown')
```

- `organizationId` — tenant boundary
- `paymentSourceId` — or 'unknown' if not set
- `utr` or `externalReference` — whichever is present (or 'no-ref')
- `amount` — as string with exactly 2 decimal places
- `receivedAt` — UTC date at day level (YYYY-MM-DD)
- `sourceAccount` — or 'unknown'

## Classification

### Exact duplicate
- Same UTR + same amount (any date)
- OR same reference + same amount + same day

Exact duplicates are **never** committed automatically. They require staff
review and explicit override.

### Probable duplicate
- Same UTR + same amount + within 7 days

Probable duplicates require staff review.

### Possible duplicate
- Same amount + same payer name (no UTR match) + within 7 days

Possible duplicates require staff review.

### Not a duplicate
- No match found

## Critical rule

**Two different payments with the same amount alone are NOT duplicates.**
At least two independent signals must match (UTR + amount, or amount +
payer name, etc.).

## Storage

Each duplicate candidate is stored in the `DuplicateCandidate` table:
- `fingerprint` — the deterministic hash
- `classification` — exact / probable / possible / none
- `matchingSignals` — JSON array of signal descriptions (e.g. "UTR match: UTR123", "Amount match: 5000.00")
- `existingPaymentId` — the payment this row duplicates (for exact/probable)
- `amount` — the row's amount

## Override

Duplicate rows remain uncommitted unless explicitly overridden by an
authorized user via the `overrideDuplicateRowIds` parameter in the commit
request. The user must have `payments.import` permission.
