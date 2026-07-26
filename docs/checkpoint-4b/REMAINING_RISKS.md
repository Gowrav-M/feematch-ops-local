# Checkpoint 4B — Remaining Risks

## 1. Previous payer relationships not implemented

**Risk**: The `PREVIOUS_CONFIRMED_PAYER_RELATIONSHIP` rule is reserved but not
implemented. Currently, the matching engine does not use historical confirmed
payer-to-student relationships as a signal.

**Mitigation**: The rule weight is defined (750) but the rule function is not
in `ALL_RULES`. A future enhancement will derive relationships from confirmed
`MatchDecision` rows and add the rule to the generator.

**Impact if unmitigated**: Matching relies on current data only, not historical
patterns. This is acceptable for the initial pilot.

## 2. No full performance test with 10,000 students

**Risk**: The performance test with 10,000 students and 1,000 unmatched payments
is documented but not run as part of the automated test suite (too slow for CI).

**Mitigation**: The architecture uses indexed database narrowing to avoid
loading all students into memory. The `MAX_CANDIDATES` limit (10) caps memory
usage per payment.

**Impact if unmitigated**: Performance at scale is unverified. A future load
test should be run before production deployment with large orgs.

## 3. Two-phase confirmation has a small window

**Risk**: `confirmCandidate` uses a two-phase approach: Phase 1 locks + marks
the case as `confirmed`, Phase 2 calls `confirmPaymentMatch`. If Phase 2 fails,
the case is `confirmed` but no `PaymentMatch` exists.

**Mitigation**: If Phase 2 fails, the user can reverse the decision (which
reopens the case). The case status (`confirmed`) prevents concurrent
confirmations during the window.

**Impact if unmitigated**: In rare cases, a case might be `confirmed` without a
`PaymentMatch`. This is detectable (the decision exists but no match) and
recoverable (reverse + re-confirm).

## 4. Old `matching.ts` still exists

**Risk**: The pre-Checkpoint-4B `src/lib/matching.ts` still exists and is used
by `batch-confirm` and `payments/[id]` routes. The new engine is at
`src/lib/matching/index.ts`.

**Mitigation**: The old file is preserved for backward compatibility. New
reconciliation routes import from `@/lib/matching/index` explicitly. A future
refactor could migrate the old routes to the new engine.

**Impact if unmitigated**: Two matching engines coexist. No data conflict
(they use different tables), but it's technical debt.

## 5. No LLM or AI matching

**Risk**: The matching engine is purely deterministic. No LLM, embeddings, or
probabilistic matching is used. This is by design but may limit matching
quality for ambiguous cases.

**Mitigation**: The `requiresReview` flag marks ambiguous cases for manual
review. Staff can manually search and confirm students.

**Impact if unmitigated**: Some matches that an AI could resolve will require
human review. This is acceptable (and preferred) for financial reconciliation.

## 6. No live student data sync

**Risk**: If student data (phone, name, contacts) changes after candidates are
generated, the candidates may be stale.

**Mitigation**: `regenerateCandidatesForCase` invalidates old candidates and
generates new ones. The UI has a "Regenerate" button.

**Impact if unmitigated**: Stale candidates may be shown until regeneration.
Users can click "Regenerate" to refresh.

## Priority recommendations for the next phase

1. **Implement previous-payer-relationships** — derive from confirmed MatchDecisions
2. **Migrate old matching.ts routes** — move batch-confirm to the new engine
3. **Add pg_trgm indexes** — for faster name search at scale
4. **Run load test** — verify performance with 10,000+ students
5. **Add automatic regeneration** — when student data changes, invalidate affected cases
