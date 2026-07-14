# FeeMatch Ops — Pilot Checklist

**Date:** 2026-07-14
**Status:** Outline (to be completed in Checkpoint 7)

---

## 1. Institute Setup

- [ ] Create organisation in production
- [ ] Configure organisation name, city, currency (INR), timezone (Asia/Kolkata)
- [ ] Create branches (if multi-branch)
- [ ] Create batches with codes
- [ ] Set retention policy (default 365 days)

## 2. User Invitations

- [ ] Invite Owner (institute director)
- [ ] Invite Finance Manager (accounts team)
- [ ] Invite Reconciliation Operators (front office staff)
- [ ] Invite Viewer (optional — for teachers/management)
- [ ] Verify each user has completed email verification
- [ ] Verify each user can log in and see the correct organisation
- [ ] Confirm role assignments match responsibilities

## 3. Fee Plan Import

- [ ] Create fee plans (Monthly Tuition ₹6,000, Quarterly ₹16,000, Registration ₹2,500)
- [ ] Import fee instances for all students for the current cycle
- [ ] Verify due dates are correct
- [ ] Verify amounts match the institute's fee structure
- [ ] Apply discounts/scholarships where applicable

## 4. Student Import

- [ ] Prepare student CSV (studentCode, name, phone, batch, branch)
- [ ] Import students via Import Centre
- [ ] Verify all students imported correctly
- [ ] Add guardian contacts for each student
- [ ] Verify payer aliases are set up for common payer names

## 5. Payment Source Configuration

- [ ] Configure bank statement import format (test with a sample file)
- [ ] Configure UPI export format (test with PSP export)
- [ ] Configure Razorpay webhook (if using gateway)
  - [ ] Set webhook secret in PaymentSource
  - [ ] Add webhook URL to Razorpay dashboard
  - [ ] Test with a test payment
- [ ] Configure Cashfree webhook (if using gateway)
  - [ ] Set webhook secret in PaymentSource
  - [ ] Add webhook URL to Cashfree dashboard
  - [ ] Test with a test payment

## 6. Bank/Export Format Validation

- [ ] Import a real bank statement CSV (test mode)
- [ ] Verify column mapping works correctly
- [ ] Verify amount parsing (₹ vs raw number)
- [ ] Verify date parsing (DD/MM/YYYY vs MM/DD/YYYY)
- [ ] Verify UTR extraction
- [ ] Verify duplicate detection (import the same file twice — second should flag duplicates)

## 7. Reconciliation Policy

- [ ] Set auto-match threshold (recommend: 98% for pilot)
- [ ] **Keep auto-match DISABLED for the first cycle** — all matches manual
- [ ] Set `autoMatchMaxAmount` to ₹50,000 (large payments always manual)
- [ ] Train staff on the reconciliation workflow:
  - [ ] Queue → select payment → Evidence → Review matches → Confirm
  - [ ] Split payment across fee instances
  - [ ] Handle overpayments (credit balance)
  - [ ] Handle duplicates (mark as duplicate)
  - [ ] Handle refunds

## 8. Auto-Match Policy

- [ ] **Disabled by default for pilot**
- [ ] After first cycle: evaluate match accuracy
- [ ] If accuracy > 99%, consider enabling auto-match for scores ≥ 98%
- [ ] Monitor auto-match decisions daily for the first week

## 9. Message Template Approval

- [ ] Review and approve WhatsApp templates:
  - [ ] `remaining` — "Dear {{parent_name}}, {{student_name}}'s fee of ₹{{amount}} is due on {{due_date}}."
  - [ ] `receipt` — "Payment of ₹{{amount}} received for {{student_name}}. Receipt: {{receipt_no}}"
  - [ ] `failed` — "Payment of ₹{{amount}} could not be verified. Please contact the office."
- [ ] Submit templates for DLT approval (required for Indian WhatsApp Business)
- [ ] Test each template with a test student
- [ ] Verify consent status for each student before sending

## 10. Staff Training

- [ ] Train on Overview dashboard (KPIs, reconciliation breakdown)
- [ ] Train on Reconciliation workflow (queue → evidence → match → confirm)
- [ ] Train on Fee Ledger (opening, charge, allocation, credit, closing)
- [ ] Train on Payments register (verification source, allocated/unallocated)
- [ ] Train on Imports (file upload, column mapping, validation, rollback)
- [ ] Train on Audit Log (how to trace a financial action)
- [ ] Train on Exception handling (duplicate, unresolved, refund)
- [ ] Document common scenarios in a quick-reference guide

## 11. First-Cycle Monitoring

- [ ] **Week 1:** Daily check of:
  - [ ] All imports processed correctly
  - [ ] All webhooks received and processed
  - [ ] No financial-invariant violations
  - [ ] No failed background jobs
  - [ ] Match accuracy (manual review of all auto-matches if enabled)
- [ ] **Week 2:** Daily check of:
  - [ ] Reconciliation queue backlog (should be decreasing)
  - [ ] Message delivery rates
  - [ ] Exception resolution times
- [ ] **Week 3-4:** Weekly check, transition to steady-state operations

## 12. Rollback Procedure

- [ ] Document the rollback steps for each integration:
  - [ ] Disable webhooks in provider dashboard
  - [ ] Disable auto-match in Settings
  - [ ] Pause background jobs
  - [ ] Export all data (backup before changes)
  - [ ] Roll back to previous deployment if needed

## 13. Support Escalation

- [ ] Define escalation path:
  - [ ] Level 1: Institute admin (can resolve most issues via UI)
  - [ ] Level 2: FeeMatch support (email/Slack)
  - [ ] Level 3: Engineering on-call (SEV-1/SEV-2)
- [ ] Create a support channel (Slack Connect or email)
- [ ] Document known issues and workarounds

## 14. Data Export Procedure

- [ ] Train admin on how to export data:
  - [ ] Reports → export as CSV
  - [ ] Audit log export
  - [ ] Full organisation data export (via script)
- [ ] Verify export includes all financial records
- [ ] Verify export is in a format the institute's accountant can use

## 15. Pilot Dashboard

The admin dashboard should show:
- [ ] Payments ingested (count + amount)
- [ ] Payments matched (count + percentage)
- [ ] Payments allocated (count + amount)
- [ ] Payments unresolved (count + amount)
- [ ] Duplicates detected (count)
- [ ] Student credit balance (total)
- [ ] Failed imports (count)
- [ ] Failed jobs (count)
- [ ] Average resolution time (unmatched → matched)
