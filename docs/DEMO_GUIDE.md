# Demo Guide

## Login

- URL: http://localhost:3000
- Email: owner@demo.feematch.in
- Password: password123

## Demo Data

- 2 organisations (BrightMinds Academy + Sunrise Tutorials)
- 6 users across 6 roles
- 30 students with contacts, batches, fee instances
- 27 payments (20 matched, 3 partial, 2 unknown, 1 duplicate, 1 bank-only)
- 5 exceptions requiring attention

## Key Workflows

1. **Overview** — dashboard with reconciliation breakdown
2. **Payments** — list of all payments with filters
3. **Reconciliation** — match candidates with confidence bands
4. **Import** — upload CSV/XLSX bank statements
5. **Fee Ledger** — student fee instances with ledger columns
6. **Students** — student directory with account details
7. **Audit** — immutable audit trail

## Role-Based Access

| Role | What you can do |
|------|----------------|
| Owner | Everything |
| Admin | Everything |
| Finance Manager | Import, reconcile, refund, receipts |
| Operator | Reconcile, confirm matches, receipts |
| Viewer | Read-only |
| Auditor | Read-only + audit log |
