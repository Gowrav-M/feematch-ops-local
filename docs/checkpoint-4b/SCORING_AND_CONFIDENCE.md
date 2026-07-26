# Checkpoint 4B — Scoring and Confidence

## Scores are NOT probabilities

A score is a **deterministic ranking score** (weight sum), NOT a statistical
probability. The score is used to rank candidates and assign confidence bands.
Users see confidence bands, not percentages.

## Total score computation

```
totalScore = sum of all evidence weights (positive + negative)
```

- Positive evidence adds to the score.
- Negative evidence subtracts from the score.
- A candidate with a net negative score is excluded from the ranked list.

## Confidence bands

| Band | Criteria | Description |
|------|----------|-------------|
| **verified** | Strong positive signal (≥750) + no conflicts + score ≥800 | Strong identifying signal present |
| **high** | score ≥500 + no conflicts | Multiple supporting signals |
| **medium** | score ≥200 | Some supporting signals |
| **low** | score >0 but <200, OR weak conflicts only | Weak signals only, manual review recommended |
| **conflicting** | Strong negative evidence (≤-500) OR net negative score | Manual review required |

## Critical rules

- **Amount alone never produces a high-confidence match.** The `AMOUNT_MATCHES_ONE_OPEN_FEE` rule is a medium signal (weight 200) — it contributes to the score but is not sufficient for `verified` or `high` without other signals.
- **Name similarity alone never produces automatic confirmation.** The `PARTIAL_NAME_SIMILARITY` rule is a weak signal (weight ≤50) — it cannot produce a high confidence band alone.
- **At least two independent signals must match** for a positive candidate.

## Determinism

The same payment + student data + rule version must produce:
- The same set of candidates
- The same total scores
- The same confidence bands
- The same ranks

This is verified by the `deterministic rerun` test.

## Versioning

Rule weights are stored per version in the `MatchingRuleVersion` table. The
current version is `4b.1.0`. When weights change, a new version is created,
and old candidates retain their original `ruleVersion` for audit.
