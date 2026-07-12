# FeeMatch Ops — Financial Invariant Report

**Date:** 2026-07-12
**Method:** API queries against live demo database

## Financial Invariant

**Rule:** Total payment amount = Allocated + Matched but unallocated + Unmatched + Refunded/reversed

## Values

| Component | Amount |
|-----------|--------|
| Total payment amount | ₹1,89,000 |
| Matched and allocated (to fee instances) | ₹1,44,000 |
| Matched but unallocated (credit balance) | ₹6,000 |
| Unmatched (awaiting reconciliation) | ₹39,000 |
| Refunded or reversed | ₹0 |
| **Sum** | **₹1,89,000** |

## Invariant Check

✓ **PASS** — Sum (₹1,89,000) equals total payment amount (₹1,89,000)

## Explanation of Matched but Unallocated (₹6,000)

When a payment is matched to a student but the full amount is not allocated to fee instances, the difference is a credit balance. For example:

- Payment: ₹6,000 from Rajesh Sharma
- Fee instance due: ₹5,000 (July tuition, already partially paid ₹1,000)
- Allocated: ₹5,000 (completes the fee instance)
- Credit: ₹1,000 (unallocated surplus)

This ₹6,000 represents the difference between matched payment amounts (₹1,50,000) and fee instance paid amounts (₹1,44,000). It is not a data inconsistency — it is an expected business state where payments exceed the outstanding fee balance at the time of allocation.

## Cross-Screen Totals

| Screen | Total Due | Total Collected | Outstanding |
|--------|-----------|-----------------|-------------|
| Overview | ₹2,28,000 | ₹1,44,000 | ₹84,000 |
| Fee Ledger | ₹2,28,000 | ₹1,44,000 | ₹84,000 |
| Payments (matched) | — | ₹1,50,000 | ₹39,000 (unmatched) |
| Reports | ₹2,28,000 | ₹1,44,000 | ₹84,000 |

## Payment Breakdown

| Status | Count | Amount |
|--------|-------|--------|
| Matched | 23 | ₹1,50,000 |
| Unmatched | 1 | ₹6,000 |
| Unresolved | 5 | ₹33,000 |
| Duplicate | 1 | ₹6,000 |
| Refund | 1 | — |
| **Total** | **31** | **₹1,89,000** |

Note: The ₹6,000 matched-but-unallocated is included in the ₹1,50,000 matched total. It has been matched to a student but the full amount was not needed for fee allocation.
