# Checkpoint 4A — Normalization

Normalization converts raw string values from import files into the canonical
types used by `CanonicalPaymentRecord`. All money normalization uses Prisma
Decimal — never JavaScript Float.

## Amount normalization (`normalizeAmount`)

Handles:
- Indian currency symbols: `₹1,234.56`, `Rs. 1,23,456`
- Commas as thousands separators (both Indian and international)
- Suffixes: `5000/-`
- Parentheses as negative: `(123.45)` → `-123.45`
- Debit/Credit indicator: if `debitCredit` is `debit`/`dr`/`d`/`reversal`/`reversed`, the amount is negated

Returns `{ decimal, warning }` where `warning` is a string if the value was
ambiguous, or `null` if the normalization was clean.

## Date normalization (`normalizeDate`)

Handles:
- ISO 8601: `YYYY-MM-DD`, `YYYY-MM-DDTHH:MM:SS`
- DD/MM/YYYY (default for Indian sources when ambiguous)
- MM/DD/YYYY (when first part > 12, it must be DD/MM)
- DD-MM-YYYY
- 2-digit years: `DD/MM/YY` (year < 50 → 20XX, year ≥ 50 → 19XX)
- Excel serial dates (days since 1899-12-30, accounting for the 1900 leap year bug)
- Timestamps with time components

Returns `{ date, warning }`. For ambiguous dates (both parts ≤ 12), defaults
to DD/MM/YYYY and adds a warning.

All dates are converted to UTC. The original source value is preserved in
`originalReceivedAt` for audit.

## Phone normalization (`normalizePhone`)

Handles:
- Indian 10-digit: `9876543210`
- +91 prefix: `+919876543210` → `9876543210`
- 0 prefix: `09876543210` → `9876543210`
- Spaces and dashes: `98765 43210` → `9876543210`

Returns `null` if the phone number is malformed (not 6-15 digits after
normalization, or doesn't match the Indian mobile pattern).

## Payer name normalization (`normalizePayerName`)

- Title case: `JOHN DOE` → `John Doe`, `john doe` → `John Doe`
- Collapses multiple spaces

## UTR/reference normalization (`normalizeUtr`)

- Uppercase
- Remove whitespace

## Whitespace normalization (`normalizeWhitespace`)

- Trim
- Collapse multiple spaces into one
- Return `null` for empty strings

## What is rejected or flagged

- **Zero amount** → `INVALID_AMOUNT` (error)
- **Negative amount** → `INVALID_AMOUNT` (error — use the refund workflow for reversals)
- **Amount exceeding limit** → `AMOUNT_EXCEEDS_LIMIT` (error, limit = 1e12)
- **Invalid date** → set to `now`, add normalization warning
- **Missing reference** (neither UTR nor externalReference) → `MISSING_REFERENCE` (error)
- **Malformed phone** → set to `null`, add normalization warning
- **Unsupported currency** → `UNSUPPORTED_CURRENCY` (error)
- **Future date** (more than 1 day in the future) → `FUTURE_DATE` (warning)

**Never silently coerce an ambiguous value.** Ambiguous values are either
flagged with a warning or rejected with an error.
