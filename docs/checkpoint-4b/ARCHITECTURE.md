# Checkpoint 4B — Architecture

## Overview

Checkpoint 4B adds a **Deterministic Matching and Reconciliation Engine**
that generates explainable payment-to-student match candidates, presents
supporting and conflicting evidence, allows authorized staff to confirm or
reject suggestions, and safely hands confirmed decisions to the Checkpoint 3
financial service layer.

**No financial allocation occurs merely because a candidate score is high.**
Allocation remains a separate explicit financial command.

## Key principles

1. **Deterministic** — same payment + student data + rule version = same candidate order and score
2. **Versioned** — rule versions are stored in `MatchingRuleVersion` table
3. **Explainable** — every candidate stores all contributing evidence (rule, weight, source/student values, explanation)
4. **Confidence bands** — verified/high/medium/low/conflicting (NOT statistical probability)
5. **No automatic allocation** — confirmation only creates a `PaymentMatch`, not a `PaymentAllocation`
6. **Historical decisions preserved** — reversals create new `MatchDecision` rows, never delete old ones
7. **Concurrency-safe** — `SELECT ... FOR UPDATE` on Payment + ReconciliationCase serializes concurrent decisions

## Files

### Matching engine (`src/lib/matching/`)

| File | Purpose |
|------|---------|
| `types.ts` | `MatchCandidate`, `MatchEvidence`, `ConfidenceBand`, `RuleWeights`, `DecisionType`, `CaseStatus`, `CURRENT_RULE_VERSION` |
| `weights.ts` | `DEFAULT_WEIGHTS` for all rules, `getWeights(version)` |
| `normalization.ts` | Name/phone/code/description normalization (NFC, honorific removal, initial expansion, name reordering, UPI handle extraction) |
| `rules.ts` | 8 positive rules + 2 negative rules, each returns `MatchEvidence` or null |
| `evidence.ts` | `splitEvidence`, `computeTotalScore`, `summarizeEvidence` |
| `candidate-generator.ts` | `generateCandidatesForPayment` — narrows students via indexed DB queries, runs all rules, collects evidence |
| `candidate-ranker.ts` | `rankCandidates` — sorts by score, assigns ranks with ties, retains max 10 |
| `confidence.ts` | `classifyConfidenceBand` — verified/high/medium/low/conflicting |
| `conflicts.ts` | Conflict detection (multiple students equally strong, amount conflicts, settled fees, invalid payment state) |
| `fee-suggestions.ts` | `suggestFeeInstance` — informational only (exact_fit/partial/split/surplus/no_open_fee) |
| `reconciliation-case.ts` | `generateCandidatesForCase` — orchestrates case creation, candidate generation, persistence |
| `decisions.ts` | `confirmCandidate`, `rejectCandidate`, `reverseDecision`, `reopenCase`, `markUnableToResolve` |
| `index.ts` | Barrel export |

### API routes (`src/app/api/reconciliation/`)

| Route | Method | Permission |
|-------|--------|------------|
| `/api/reconciliation/cases` | GET | `reconciliation.view` |
| `/api/reconciliation/cases/[id]` | GET | `reconciliation.view` |
| `/api/reconciliation/generate` | POST | `reconciliation.confirm` |
| `/api/reconciliation/cases/[id]/regenerate` | POST | `reconciliation.confirm` |
| `/api/reconciliation/cases/[id]/confirm` | POST | `reconciliation.confirm` |
| `/api/reconciliation/cases/[id]/reject` | POST | `reconciliation.confirm` |
| `/api/reconciliation/cases/[id]/reverse` | POST | `reconciliation.reverse` |
| `/api/reconciliation/cases/[id]/reopen` | POST | `reconciliation.reverse` |
| `/api/reconciliation/cases/[id]/unable-to-resolve` | POST | `reconciliation.confirm` |
| `/api/reconciliation/cases/[id]/fee-suggestions` | GET | `reconciliation.view` |

### UI integration (`src/components/shared/`)

| File | Purpose |
|------|---------|
| `reconciliation-candidates.tsx` | `ReconciliationCandidatesPanel` — fetches candidates, displays confidence bands + evidence, confirmation dialog |
| `confidence-meter.tsx` | `ConfidenceBandPill` — displays verified/high/medium/low/conflicting band |

## Database

### Checkpoint 4B tables

- `ReconciliationCase` — 1:1 with Payment, tracks status + assigned user + rule version
- `MatchCandidate` — payment→student suggestion with score + confidence band + rank
- `MatchEvidence` — per-candidate evidence (rule, weight, source/student values, explanation)
- `MatchDecision` — confirm/reject/reverse/reopen history (never deleted)
- `MatchingRuleVersion` — versioned rule weights

### Migration

`20260726010000_checkpoint4b_reconciliation_schema`

## Permissions

3 new permissions added:
- `reconciliation.view` — granted to all roles (viewer, auditor, operator, finance_manager, admin, owner)
- `reconciliation.confirm` — granted to operator, finance_manager, admin, owner (NOT viewer, NOT auditor)
- `reconciliation.reverse` — granted to finance_manager, admin, owner (NOT operator, NOT viewer, NOT auditor)
