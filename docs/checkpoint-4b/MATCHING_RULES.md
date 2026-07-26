# Checkpoint 4B — Matching Rules

## Rule version

Current version: `4b.1.0`

The matching engine is deterministic and versioned. The same payment + student
data + rule version must produce the same candidate order and score. Rule
versions are stored in the `MatchingRuleVersion` table.

## Signal categories

| Category | Description | Weight range |
|----------|-------------|--------------|
| strong | Individually sufficient for 'high' confidence | 750–1000 |
| medium | Contribute to score, not sufficient alone | 100–350 |
| weak | Small contributions, require multiple signals | 30–60 |
| negative | Subtract from score (conflicting evidence) | -100 to -10000 |

## Strong signals

### EXACT_STUDENT_CODE_IN_DESCRIPTION (weight: 1000)
The payment description or reference contains the student's exact code.
**Explanation**: "Payment description contains the student's exact code 'SC-123'."

### EXACT_REGISTERED_PHONE (weight: 900)
The payer phone exactly matches the student's primary registered phone.
**Explanation**: "Registered phone exactly matches the payer phone."

### EXACT_GUARDIAN_PHONE (weight: 850)
The payer phone exactly matches a guardian/parent phone.
**Explanation**: "Guardian/parent phone exactly matches the payer phone."

### EXACT_VERIFIED_PAYER_IDENTIFIER (weight: 800)
The payer name or phone matches a verified payer alias for the student.
**Explanation**: "Payer phone matches a verified payer alias for this student."

### EXPLICIT_STUDENT_PAYMENT_REFERENCE (weight: 950)
(Reserved for future explicit student-payment reference mapping)

### PREVIOUS_CONFIRMED_PAYER_RELATIONSHIP (weight: 750)
(Reserved for future previous-payer-relationship signal)

## Medium signals

### NORMALIZED_GUARDIAN_NAME (weight: 300)
The payer name matches a guardian's normalized name.

### NORMALIZED_STUDENT_NAME (weight: 350)
The payer name matches the student's normalized name.

### PAYER_NAME_PRIOR_CONFIRMED (weight: 250)
(Reserved for future prior-confirmed-payer-name signal)

### AMOUNT_MATCHES_ONE_OPEN_FEE (weight: 200)
The payment amount exactly matches exactly one open fee instance for the student.

### BRANCH_SOURCE_CONSISTENCY (weight: 100)
(Reserved for future branch/source consistency signal)

## Weak signals

### PARTIAL_NAME_SIMILARITY (weight: 50 × similarity ratio)
The payer name has token overlap with the student or guardian name (Jaccard similarity ≥ 0.5).

### PAYMENT_DATE_NEAR_DUE_DATE (weight: 40)
(Reserved for future date-proximity signal)

### AMOUNT_NEAR_OUTSTANDING_BALANCE (weight: 60)
(Reserved for future amount-proximity signal)

### COMMON_PAYER_SURNAME (weight: 30)
(Reserved for future surname-match signal)

## Negative signals

### PHONE_BELONGS_TO_ANOTHER_STUDENT (weight: -700)
The payer phone belongs to a different student.

### STUDENT_DIFFERENT_ORGANISATION (weight: -10000)
The student belongs to a different organisation (cross-tenant).

### AMOUNT_CONFLICTS_ALL_OPEN_FEES (weight: -200)
The payment amount doesn't match any open fee instance for the student.

### PAYER_CONFIRMED_FOR_ANOTHER_STUDENT (weight: -600)
(Reserved for future prior-confirmed-for-another signal)

### MULTIPLE_STUDENTS_EQUALLY_STRONG (weight: -150)
Multiple students have equally strong evidence.

### CANDIDATE_STUDENT_INACTIVE (weight: -500)
The candidate student is marked inactive.

### FEE_INSTANCE_ALREADY_SETTLED (weight: -100)
All fee instances for the student are already settled.

### PAYMENT_DUPLICATE_REFUNDED_REVERSED (weight: -10000)
The payment is duplicate, refunded, reversed, or rolled back.

## Critical rules

- **Amount alone never produces a high-confidence match.**
- **Name similarity alone never produces automatic confirmation.**
- Two payments with the same amount alone are NOT duplicates.
- At least two independent signals must match for a positive candidate.
