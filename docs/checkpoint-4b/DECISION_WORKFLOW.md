# Checkpoint 4B — Decision Workflow

## Case states

```
unmatched → evaluating → suggested → confirmed
                     ↘ review_required ↗
                          ↘ rejected
                          ↘ duplicate
                          ↘ unable_to_resolve
```

- `unmatched`: no candidates yet
- `evaluating`: candidates being generated
- `suggested`: candidates generated, top candidate is confident
- `review_required`: candidates generated but top candidate needs review
- `confirmed`: a candidate has been confirmed (PaymentMatch created)
- `rejected`: all candidates rejected
- `duplicate`: payment marked as duplicate
- `unable_to_resolve`: staff cannot identify the payer

## Decision types

| Decision | Permission | Description |
|----------|------------|-------------|
| `confirm` | `reconciliation.confirm` | Confirm a candidate → creates PaymentMatch (NO allocation) |
| `reject` | `reconciliation.confirm` | Reject a candidate |
| `reverse` | `reconciliation.reverse` | Reverse a confirmed decision → reopens the case |
| `reopen` | `reconciliation.reverse` | Reopen a resolved case |
| `unable_to_resolve` | `reconciliation.confirm` | Mark case as unable to resolve |
| `duplicate` | `payments.reconcile` | Mark payment as duplicate (via Checkpoint 3) |

## Confirmation flow

1. **Require authentication** — `requireOrganisationContext()`
2. **Require permission** — `requirePermission(ctx, 'reconciliation.confirm')`
3. **Verify organization ownership** — case must belong to ctx.organizationId
4. **Lock the payment + case** — `SELECT ... FOR UPDATE` on both rows
5. **Reject already-resolved cases** — if status is confirmed/rejected/duplicate/unable_to_resolve, return 409
6. **Create MatchDecision** — record the confirm decision with actor, reason, candidate
7. **Update case status** — set to `confirmed`, `resolvedAt`, `resolvedBy`
8. **Invalidate other candidates** — set `invalidatedAt` on non-selected candidates
9. **Call Checkpoint 3 `confirmPaymentMatch`** — creates the PaymentMatch record (does NOT allocate)
10. **Commit transactionally** — all writes in one `prisma.$transaction`

**CRITICAL**: Confirmation does NOT allocate the payment. Allocation is a
separate explicit financial command (`allocatePayment` or `splitPayment`).

## Reversal flow

1. Verify the previous decision exists and is a `confirm`
2. Check if already reversed (prevent double reversal)
3. Create a new `MatchDecision` with `decisionType='reverse'` and `previousDecisionId`
4. Reopen the case (status → `unmatched`, clear `resolvedAt`/`resolvedBy`)

Historical decisions are NEVER deleted. The reversal creates a new row
referencing the previous one.

## Concurrency safety

Two staff users simultaneously confirming the same payment for different
students:
- The `SELECT ... FOR UPDATE` on Payment + ReconciliationCase serializes the
  transactions.
- The first transaction commits, setting status to `confirmed`.
- The second transaction acquires the lock, sees status is `confirmed`, and
  returns 409 `CASE_ALREADY_RESOLVED`.
- Exactly one `MatchDecision` with `decisionType='confirm'` is created.
- The payment remains financially consistent (only one `PaymentMatch`).

## Audit

Every decision creates a `MatchDecision` row recording:
- organizationId, actorId, actorName, actorRole
- paymentId, reconciliationCaseId, selectedStudentId, candidateId
- decisionType, reason, ruleVersion
- previousDecisionId (for reversals)
- createdAt

Concurrent conflicts are auditable — both attempts are visible in the
transaction logs.
