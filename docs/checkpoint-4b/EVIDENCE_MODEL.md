# Checkpoint 4B — Evidence Model

Every `MatchCandidate` stores all contributing evidence as `MatchEvidence` rows.
Each evidence row records:

| Field | Type | Description |
|-------|------|-------------|
| `ruleName` | TEXT | The rule that produced this evidence (e.g. `EXACT_REGISTERED_PHONE`) |
| `signalCategory` | TEXT | `strong` \| `medium` \| `weak` \| `negative` |
| `weight` | DECIMAL(7,2) | Contribution to score (positive for supporting, negative for conflicting) |
| `matchedSourceValue` | TEXT | The value from the payment (e.g. the payer phone) |
| `studentValue` | TEXT | The value from the student (e.g. the registered phone) |
| `positive` | BOOLEAN | `true` = supporting evidence, `false` = conflicting evidence |
| `explanation` | TEXT | Human-readable explanation |

## Example evidence

### Positive evidence
```
ruleName: EXACT_REGISTERED_PHONE
signalCategory: strong
weight: 900
matchedSourceValue: 9876543210
studentValue: 9876543210
positive: true
explanation: "Registered phone exactly matches the payer phone."
```

### Negative evidence
```
ruleName: PHONE_BELONGS_TO_ANOTHER_STUDENT
signalCategory: negative
weight: -700
matchedSourceValue: 9876543210
studentValue: null
positive: false
explanation: "Phone evidence conflicts — the payer phone belongs to another student."
```

## Evidence aggregation

1. All rules are run against each candidate student.
2. Each rule returns a `MatchEvidence` contribution or null.
3. Evidence is split into `positiveEvidence` and `conflictingEvidence`.
4. `totalScore` = sum of all evidence weights (positive + negative).
5. `confidenceBand` is classified based on `totalScore` + presence of strong signals.

## Human-readable explanations

Every evidence row includes a `explanation` field that is shown to users:

- "Registered phone exactly matches the payer phone."
- "Payment amount equals the student's only open fee instance outstanding balance."
- "Two other students share the same guardian surname."
- "Phone evidence conflicts — the payer phone belongs to another student."

These explanations are displayed in the reconciliation UI alongside the confidence band.
