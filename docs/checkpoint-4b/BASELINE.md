# Checkpoint 4B — Baseline

**Start**: 2026-07-24
**Branch**: `checkpoint-4b-reconciliation-matching`
**Starting commit**: `312efbb7cc7b471825ffe14be78b61f8034e3c86` (Checkpoint 4A final)

## Goal

Build a deterministic, explainable, versioned matching and reconciliation engine that:
- generates payment-to-student match candidates with supporting and conflicting evidence
- presents confidence bands (not statistical probability)
- allows authorized staff to confirm or reject suggestions
- safely hands confirmed decisions to the Checkpoint 3 financial service layer
- never allocates payments merely because a candidate score is high

## Starting state (verified)

- **Branch**: `checkpoint-4b-reconciliation-matching` (created from `main`)
- **Working tree**: clean
- **Checkpoint 4A final commit**: `312efbb7cc7b471825ffe14be78b61f8034e3c86`
- **TypeScript**: 0 errors
- **Lint**: 0 errors, 0 warnings
- **Vitest**: 143/143 pass (62 Checkpoint 2 + 36 financial + 6 concurrency + 39 ingestion)
- **Ledger**: 10/10 pass
- **Database**: PostgreSQL 18 (embedded) on port 5433 (dev) + 5434 (test)
- **Migrations applied**: 7 (4 from Checkpoint 2 + 2 from Checkpoint 3 + 1 from Checkpoint 4A)

## What already exists at the baseline (preserved, NOT modified)

### Existing matching engine (`src/lib/matching.ts`)

A pre-Checkpoint-4B deterministic matching engine exists with:
- `generateCandidates()` — rule-based candidate generation
- `persistSuggestions()` — saves candidates to `MatchSuggestion` table
- `MatchCandidate` interface with score, reasons, conflicts
- Normalization helpers (name, phone)
- Levenshtein-ish token overlap for name similarity

Checkpoint 4B will replace this with a more comprehensive versioned engine at
`src/lib/matching/` (a new directory). The old `src/lib/matching.ts` is
preserved as-is for backward compatibility with `batch-confirm` and other
routes — the new engine lives alongside it.

### Existing reconciliation UI (`src/components/views/reconciliation.tsx`)

An approved reconciliation UI exists (820 lines) with:
- Queue + exceptions tabs
- Payment evidence panel
- Match candidates panel with confidence meter
- Source-of-truth badges (gateway verified, bank verified, manual, screenshot, unverified)
- Confirmation dialog
- Mobile sequential workflow

Checkpoint 4B will connect this UI to the new API endpoints. The UI is NOT
redesigned — only the API calls are updated.

### Existing models (preserved, NOT modified)

- `MatchSuggestion` — pre-4B suggestion table (preserved for backward compat)
- `PaymentMatch` — confirmed payment-to-student match (Checkpoint 3)
- `PaymentAllocation` — payment-to-fee-instance allocation (Checkpoint 3)

### Checkpoint 3 financial service layer (preserved, frozen)

The new reconciliation engine will call `confirmPaymentMatch` from
`src/lib/financial/` when a user confirms a candidate. It will NOT call
`allocatePayment` — allocation remains a separate explicit financial command.

## Plan

Eight milestone commits will be made in this order:

1. `checkpoint4b: reconciliation schema and migration` — ReconciliationCase, MatchCandidate, MatchEvidence, MatchDecision, MatchingRuleVersion models + migration
2. `checkpoint4b: matching evidence and normalization` — types.ts, normalization.ts, evidence.ts, weights.ts, rules.ts
3. `checkpoint4b: deterministic candidate engine` — candidate-generator.ts, candidate-ranker.ts, confidence.ts, conflicts.ts, reconciliation-case.ts
4. `checkpoint4b: reconciliation decisions and concurrency` — decisions.ts, previous-payer-relationships, fee-instance-suggestions, concurrency locks
5. `checkpoint4b: reconciliation api integration` — API routes for cases, candidates, decisions
6. `checkpoint4b: reconciliation ui integration` — connect existing UI to new APIs
7. `checkpoint4b: postgres security and regression tests` — integration tests + concurrency tests + performance test
8. `checkpoint4b: documentation and compact artifact` — 9 docs + run all checks + ZIP

## Constraints

- Checkpoints 2, 3, and 4A are frozen — do not modify unless a verified
  integration defect blocks this checkpoint.
- No frontend redesign — only API integration changes.
- No AI agents, LLM matching, Inngest, WhatsApp, deployment, or live bank
  integrations.
- No cron jobs or scheduled tasks.
- Matching is deterministic and versioned — same inputs + rule version =
  same candidate order and score.
- No financial allocation occurs during match confirmation — allocation is
  a separate explicit financial command.
- Confidence bands (verified/high/medium/low/conflicting), not statistical
  probability.
- Every contributing rule, weight, matched value, and student value is
  stored as evidence.
- Historical match decisions are never deleted.
