# Checkpoint 4B — Concurrency

## Strategy

Concurrent decisions are serialized via `SELECT ... FOR UPDATE` row locks on
the Payment and ReconciliationCase rows. PostgreSQL's row-level locking
ensures:

1. T1 acquires the lock, verifies the case is unresolved, creates the decision,
   updates the case status to `confirmed`, commits.
2. T2 blocks on the `FOR UPDATE`. When T1 commits, T2 acquires the lock.
3. T2 re-reads the case, sees status is `confirmed`, and returns 409
   `CASE_ALREADY_RESOLVED`.

## Locks acquired

| Decision | Rows locked |
|----------|-------------|
| `confirmCandidate` | Payment + ReconciliationCase |
| `rejectCandidate` | ReconciliationCase |
| `reverseDecision` | ReconciliationCase |
| `reopenCase` | ReconciliationCase |
| `markUnableToResolve` | ReconciliationCase |

## Concurrency proofs (real PostgreSQL)

All concurrency tests run against real PostgreSQL 18 (embedded on port 5434).

### 1. Concurrent conflicting confirmation

Two simultaneous confirmations for the same payment but different students:
- Exactly one succeeds (creates MatchDecision + PaymentMatch)
- The other gets 409 `CASE_ALREADY_RESOLVED`
- Only one `MatchDecision` with `decisionType='confirm'` exists
- The case status is `confirmed`

### 2. Double reversal prevention

Two simultaneous reversals of the same decision:
- The first succeeds (creates a `reverse` MatchDecision)
- The second gets `ALREADY_REVERSED`
- Only one `reverse` MatchDecision exists

## Two-phase confirmation

`confirmCandidate` uses a two-phase approach:

**Phase 1** (inside `prisma.$transaction`):
1. Lock Payment + ReconciliationCase
2. Verify case is unresolved
3. Create MatchDecision
4. Update case status to `confirmed`
5. Invalidate other candidates
6. Commit

**Phase 2** (after commit):
7. Call Checkpoint 3 `confirmPaymentMatch` (runs its own transaction)

This ensures the case is locked before the PaymentMatch is created, preventing
concurrent confirmations. If `confirmPaymentMatch` fails, the case remains
`confirmed` but the user can reverse it.

## Why not nest transactions?

Prisma's `$transaction` interactive mode doesn't support nesting. The Checkpoint 3
financial commands (`confirmPaymentMatch`) run their own `$transaction` internally.
Calling them inside another `$transaction` would nest transactions, which Prisma
doesn't support.

The two-phase approach solves this: the lock + decision happen in Phase 1, and
the financial command runs in Phase 2 after the lock is released. The case
status (`confirmed`) prevents concurrent confirmations between Phase 1 and Phase 2.
