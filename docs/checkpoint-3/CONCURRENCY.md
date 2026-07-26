# Checkpoint 3 — Concurrency Control

## Strategy

Every money-mutating financial command acquires `SELECT ... FOR UPDATE` row locks on the relevant rows at the start of its `prisma.$transaction`. PostgreSQL's row-level locking serialises concurrent transactions against the same row:

1. **T1** acquires the lock, reads the current balance, mutates, writes audit, commits.
2. **T2** blocks on the `FOR UPDATE`. When T1 commits, T2 acquires the lock.
3. **T2** re-reads the row (seeing T1's committed changes) and validates against the new balance.

## Commands and their locks

| Command | Rows locked | Re-fetch after lock? |
|---------|-------------|----------------------|
| `allocatePayment` | Payment, FeeInstance | No (reads allocations fresh via `getPaymentAvailableBalance`) |
| `splitPayment` | Payment, all FeeInstances | No (same as above) |
| `consumeStudentCredit` | StudentCredit, FeeInstance | **Yes** — re-fetches credit after lock to see updated `consumedAmount` |
| `reverseAllocation` | Payment, FeeInstance | No |
| `issueRefund` | Payment | No (reads refunds fresh via `getPaymentRefundableBalance`) |
| `reverseRefund` | Payment | No |
| `markPaymentDuplicate` | (none — no balance mutation) | N/A |
| `confirmPaymentMatch` | Payment | No |
| `createStudentCredit` | (none — new row) | N/A |
| `reverseCredit` | StudentCredit | No |

## Why re-fetch after lock?

Prisma's `$transaction` interactive mode uses READ COMMITTED isolation. Each statement sees the latest committed data at the time the statement starts. However, if T1 reads a row, then locks it with `FOR UPDATE`, the `FOR UPDATE` blocks until T2 commits. After the lock is acquired, T1's snapshot is still from before — but the FOR UPDATE has updated the row's visibility.

To be safe, `consumeStudentCredit` re-fetches the credit row AFTER the `FOR UPDATE` to guarantee it sees T2's committed `consumedAmount`. Without the re-fetch, T1 would use its stale snapshot and could double-spend.

For `allocatePayment` and `issueRefund`, the balance is computed by reading related rows (allocations, refunds) fresh inside the transaction — those reads happen AFTER the lock is acquired, so they see the latest committed data.

## Concurrency proofs (real PostgreSQL)

All concurrency tests run against a real PostgreSQL 18 cluster (embedded) on port 5434.

### 1. Simultaneous allocation — ₹6,000 payment

Two concurrent ₹4,000 allocations against a ₹6,000 payment:
- Exactly one succeeds with `amount=4000`.
- The other is rejected with `STATE_OVERALLOCATION` (only ₹2,000 remains).
- Total allocation = ₹4,000, never ₹8,000.

### 2. Five-way allocation stress test

Five concurrent ₹2,000 allocations against ₹6,000:
- At most 3 succeed (6000/2000 = 3).
- Total allocation = `successes × 2000`, never exceeding ₹6,000.

### 3. Simultaneous credit consumption — ₹5,000 credit

Two concurrent ₹4,000 consumptions against a ₹5,000 credit:
- Exactly one succeeds.
- The other is rejected with `STATE_INSUFFICIENT_BALANCE`.
- `consumedAmount` = ₹4,000, never ₹8,000.

### 4. Simultaneous refunds — ₹6,000 payment

Two concurrent ₹4,000 refunds against a ₹6,000 payment:
- Exactly one succeeds.
- The other is rejected with `STATE_REFUND_EXCEEDED`.
- Total refunded = ₹4,000, never ₹8,000.

### 5. Concurrent same idempotency key

Two concurrent `createPayment` calls with the same key:
- At most one payment row is created.
- At least one call returns `ok`.
- The other either returns `ok` (replay) or `IDEMPOTENCY_PENDING`.

### 6. Allocation and refund race

Simultaneous `allocatePayment(6000)` + `issueRefund(1000)` against a ₹6,000 payment:
- At least one succeeds.
- `totalAllocated + totalRefunded ≤ 6000` (invariant holds).

## Test harness

The test harness (`src/__tests__/financial/test-harness.ts`) boots an embedded PostgreSQL 18 cluster on port 5434, separate from the dev cluster on port 5433. This allows dev and tests to run in parallel without interference.

- `ensureClusterStarted()` — idempotent; uses `initdb` + `pg_ctl` from `@embedded-postgres/linux-x64`
- `applyMigrations()` — runs `prisma migrate deploy` against the test cluster
- `resetFinancialDatabase()` — `TRUNCATE ... RESTART IDENTITY CASCADE` between tests
- `seedFinancialFixture()` — creates org, user, student, fee plan, fee instance, payment
