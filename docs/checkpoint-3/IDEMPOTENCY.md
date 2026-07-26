# Checkpoint 3 — Idempotency

## Behaviour

| Scenario | Result |
|----------|--------|
| Same key + same request (replay) | Returns the original cached result (byte-for-byte) |
| Same key + different request | `409 IDEMPOTENCY_CONFLICT` |
| Same key + concurrent calls | Only one executes; the other gets `IDEMPOTENCY_PENDING` or the cached result |
| Same key + previous FAILED attempt | Retry is allowed; the failed record is overwritten |
| Failed commands stored as success? | **Never.** Failed attempts are marked `status='failed'` with `errorCode`/`errorMessage`. |

## Database storage

The `IdempotencyKey` table stores:

| Column | Type | Purpose |
|--------|------|---------|
| `id` | TEXT (cuid) | Primary key |
| `organizationId` | TEXT | Tenant boundary |
| `key` | TEXT | Client-supplied idempotency key |
| `commandType` | TEXT | e.g. `allocatePayment` |
| `requestHash` | TEXT | SHA-256 of the canonicalised request payload |
| `resultId` | TEXT? | The `id` of the created record (for quick lookup) |
| `resultJson` | TEXT? | Full deterministic JSON of the result, for byte-for-byte replay |
| `errorCode` | TEXT? | Populated when `status='failed'` |
| `errorMessage` | TEXT? | Populated when `status='failed'` |
| `status` | TEXT | `pending` \| `completed` \| `failed` |
| `createdAt` | TIMESTAMP | |
| `completedAt` | TIMESTAMP? | |

**Unique constraint**: `(organizationId, key)` — this is the concurrency control. Two concurrent inserts with the same key cause the loser to receive `P2002` (unique violation), which the idempotency manager catches.

## Organisation boundaries

The unique index is on `(organizationId, key)`, so different organisations can use the same idempotency key without conflict. The `withIdempotency()` function always reads and writes with `organizationId: ctx.organizationId`.

## Request fingerprinting

`hashRequest(payload)` canonicalises the JSON by sorting object keys at every depth, then SHA-256 hashes the result. This means `{"a":1,"b":2}` and `{"b":2,"a":1}` produce the same hash.

## Concurrent same-key handling

When two calls with the same key arrive simultaneously:

1. T1 inserts a `pending` row — succeeds.
2. T2 tries to insert a `pending` row — fails with P2002 (unique violation).
3. T2 catches P2002, reads the existing row.
4. T2 sees `status='pending'` — returns `IDEMPOTENCY_PENDING` (the caller can retry shortly).
5. T1 finishes, updates the row to `status='completed'` with `resultJson`.
6. If T2 retries, it reads `status='completed'` and returns the cached `resultJson`.

## Failed-attempt retry

If a previous attempt with the same key failed (`status='failed'`), the retry path:

1. Acquires a `SELECT ... FOR UPDATE` lock on the IdempotencyKey row.
2. Re-reads the row — if still `failed`, marks it `pending` and executes the command.
3. If another concurrent retry already marked it `pending`, the loser returns `IDEMPOTENCY_PENDING`.
4. On success, updates the row to `completed` with the new `resultJson`.

This ensures failed commands are never stored as successful results, and retries are safe.

## Test evidence

- `22. idempotent retry` — same key + same request returns the original result; only one payment row exists; only one audit event.
- `23. conflicting idempotency request` — same key + different request returns `IDEMPOTENCY_CONFLICT`.
- `5. concurrent same idempotency key` — two simultaneous calls with the same key execute the command only once; only one payment row exists.
