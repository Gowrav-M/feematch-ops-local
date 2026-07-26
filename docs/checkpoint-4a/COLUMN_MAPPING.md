# Checkpoint 4A — Column Mapping

Column mapping translates source file headers (e.g. "UTR", "Transaction ID",
"Credit") into canonical field names (e.g. `utr`, `externalReference`,
`amount`).

## Automatic suggestions

The `suggestMapping(headers)` function matches headers against a list of
aliases for each canonical field. Aliases are drawn from common Indian
banking, UPI, and gateway export formats (HDFC, ICICI, SBI, Razorpay,
Cashfree, PhonePe, Google Pay, etc.).

### Alias matching

1. **Exact match** (first pass): the normalized header (lowercase, trimmed,
   collapsed spaces) exactly matches an alias.
2. **Substring match** (second pass): the normalized header contains or is
   contained in an alias (less confident, only if no exact match).

Each canonical field can only be mapped to one source column. The first
match wins.

## Canonical fields and their aliases

### `externalReference`
reference, reference no, reference number, ref no, ref number, txn ref,
transaction ref, bank reference, bank ref, rrn, retrieval reference number,
gateway reference, order id, order reference

### `utr`
utr, utr no, utr number, transaction id, txn id, transaction reference,
txn ref no, neft utr, rtgs utr, imps utr, upi ref, upi ref no, upi transaction
id, pg reference

### `payerName`
payer name, payer, remitter name, remitter, sender name, sender, depositor
name, depositor, from name, from, customer name, customer, name, student
name, parent name, guardian name

### `payerPhone`
payer phone, payer mobile, payer contact, remitter phone, remitter mobile,
sender phone, sender mobile, depositor phone, depositor mobile, from phone,
from mobile, customer phone, customer mobile, mobile, phone, contact,
mobile no, phone no, contact no

### `amount`
amount, credit, credit amount, deposit, deposit amount, received amount,
received, transaction amount, txn amount, value, value (inr), amount (inr),
credit (inr), paid amount, collected amount

### `receivedAt`
date, transaction date, txn date, value date, received at, received date,
payment date, paid date, settlement date, timestamp, time, date & time,
datetime

### `description`
description, desc, narration, narration details, particulars, details,
remarks, note, notes, transaction details, txn details, purpose

### `sourceAccount`
source account, account, account no, account number, account id, bank
account, from account, debit account, source, source id, upi id, vpa,
virtual payment address

### `paymentStatus`
status, payment status, txn status, transaction status, state, result

## Reusable mappings

Mappings can be saved per organisation + source type using the
`ImportColumnMapping` model (unique on `organizationId + sourceType + name`).
This lets users reuse the same mapping across imports without re-configuring
it each time.

## Commit gate

Rows are NOT committed until all required fields are mapped:
- `amount` — required
- `utr` OR `externalReference` — at least one required
- `receivedAt` — required (defaults to now if missing, with a warning)
