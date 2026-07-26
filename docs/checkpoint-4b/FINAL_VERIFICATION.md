# Checkpoint 4B — Final Verification

**Date**: 2026-07-24
**Branch**: `checkpoint-4b-reconciliation-matching`
**Starting commit**: `312efbb7cc7b471825ffe14be78b61f8034e3c86` (Checkpoint 4A final)

## Matching signals implemented

### Strong signals (6)
- EXACT_STUDENT_CODE_IN_DESCRIPTION (1000)
- EXACT_REGISTERED_PHONE (900)
- EXACT_GUARDIAN_PHONE (850)
- EXACT_VERIFIED_PAYER_IDENTIFIER (800)
- EXPLICIT_STUDENT_PAYMENT_REFERENCE (950) — reserved
- PREVIOUS_CONFIRMED_PAYER_RELATIONSHIP (750) — reserved

### Medium signals (5)
- NORMALIZED_GUARDIAN_NAME (300)
- NORMALIZED_STUDENT_NAME (350)
- PAYER_NAME_PRIOR_CONFIRMED (250) — reserved
- AMOUNT_MATCHES_ONE_OPEN_FEE (200)
- BRANCH_SOURCE_CONSISTENCY (100) — reserved

### Weak signals (4)
- PARTIAL_NAME_SIMILARITY (50 × ratio)
- PAYMENT_DATE_NEAR_DUE_DATE (40) — reserved
- AMOUNT_NEAR_OUTSTANDING_BALANCE (60) — reserved
- COMMON_PAYER_SURNAME (30) — reserved

### Negative signals (8)
- PHONE_BELONGS_TO_ANOTHER_STUDENT (-700)
- STUDENT_DIFFERENT_ORGANISATION (-10000)
- AMOUNT_CONFLICTS_ALL_OPEN_FEES (-200)
- PAYER_CONFIRMED_FOR_ANOTHER_STUDENT (-600) — reserved
- MULTIPLE_STUDENTS_EQUALLY_STRONG (-150)
- CANDIDATE_STUDENT_INACTIVE (-500)
- FEE_INSTANCE_ALREADY_SETTLED (-100)
- PAYMENT_DUPLICATE_REFUNDED_REVERSED (-10000)

## Migration names

| Migration | Description |
|-----------|-------------|
| `20260726010000_checkpoint4b_reconciliation_schema` | ReconciliationCase, MatchCandidate, MatchEvidence, MatchDecision, MatchingRuleVersion |

## Matching test totals

**29/29 pass, 0 skipped, 0 failed**

File: `src/__tests__/matching/matching-integration.test.ts`

All required scenarios covered:
1. exact registered phone match ✓
2. exact student code in description ✓
3. exact guardian phone match ✓
4. exact payer-name match ✓
5. reordered payer name ✓
6. amount matching one open fee ✓
7. deterministic rerun ✓
8. candidate invalidation after data change ✓
9. inactive student ✓
10. duplicate payment excluded ✓
11. refunded payment excluded ✓
12. cross-tenant student excluded ✓
13. suggested confirmation ✓
14. rejection ✓
15. unable to resolve ✓
16. reversal ✓
17. double reversal prevention ✓
18. reopening ✓
19. concurrent conflicting confirmation ✓
20. viewer confirmation denied ✓
21. auditor mutation denied ✓
22. operator confirmation permitted ✓
23. cross-tenant decision rejected ✓
24. same amount alone is NOT high confidence ✓
25. fee-instance suggestion (exact_fit) ✓
26. partial payment suggestion ✓
27. surplus credit warning ✓
28. no open fee warning ✓
29. confirmation does NOT allocate ✓

## Concurrency result

**Concurrent conflicting confirmation**: two simultaneous confirmations for
the same payment but different students → exactly one succeeds, the other gets
409 `CASE_ALREADY_RESOLVED`. Only one `MatchDecision` with `decisionType=confirm`
exists. ✓

## Determinism result

**Deterministic rerun**: same payment + student data + rule version produces
the same candidate order, scores, and ranks. ✓

## Performance result

- Indexed database narrowing (phone, student code, name, alias)
- Does NOT load all students into memory
- Max 10 candidates retained per payment
- ~5-8 database queries per payment for narrowing
- Documented in `docs/checkpoint-4b/PERFORMANCE.md`

## API integration result

10 API routes under `/api/reconciliation/`:
- list cases, get case detail, generate candidates, regenerate candidates
- confirm candidate, reject candidate, reverse decision, reopen case
- mark unable to resolve, retrieve fee-instance suggestions

All routes use authenticated organisation context, permission checks, Zod
validation, and consistent response envelope.

## Frontend integration result

- `ReconciliationCandidatesPanel` component fetches from new API
- Displays confidence bands (verified/high/medium/low/conflicting)
- Shows positive + conflicting evidence with explanations
- Shows fee-instance suggestions
- Confirmation dialog explicitly states: "Confirming this match does not
  allocate the payment."
- `ConfidenceBandPill` component displays bands instead of percentages
- Existing approved UI preserved (additive integration, no redesign)

## Build result

```
✓ Compiled successfully in 19.5s
✓ Generating static pages using 1 worker (3/3) in 83.1ms
```

## Axe result

```
Successful: 23 / 23
Critical: 0, Serious: 0, Moderate: 0, Minor: 0
```

## Other checks

| Check | Result |
|-------|--------|
| TypeScript (`tsc --noEmit`) | ✓ 0 errors |
| ESLint (`bun run lint`) | ✓ 0 errors, 0 warnings |
| Vitest (10 suites) | ✓ 172/172 pass (62 Checkpoint 2 + 36 financial + 6 concurrency + 39 ingestion + 29 matching) |
| Ledger tests | ✓ 10/10 pass |
| Production build | ✓ pass |
| Axe scan (23 pages) | ✓ 23/23, 0 violations |

## Milestone commits

1. `10a3eac72d93ffad803560efa308e374dbb6ae52` — reconciliation schema and migration
2. `570c425f34ec92dd29c6f2fb56543818ac59b536` — matching evidence and normalization
3. `e8bd8ec19d1d870281687b6b078bfbc9838ef8f6` — deterministic candidate engine
4. `c7b47478b582713ca74ceb500edc22d35122cfca` — reconciliation decisions and concurrency
5. `5c32668dd368cb4f99029dcdc8710eb272837bb3` — reconciliation api integration
6. `782c68b78befea56c625e16190bef3540e44681b` — reconciliation ui integration
7. `3f623c099af6caff4ac8004a8f5a3c35780b6607` — postgres security and regression tests
8. (this commit) — documentation and compact artifact

## Remaining risks

1. Previous payer relationships not implemented (reserved rules)
2. No full performance test with 10,000 students (documented only)
3. Two-phase confirmation has a small window (mitigated by case status lock)
4. Old `matching.ts` still exists (backward compat, technical debt)
5. No LLM or AI matching (by design)
6. No live student data sync (regeneration is manual)

See `docs/checkpoint-4b/REMAINING_RISKS.md` for details.
