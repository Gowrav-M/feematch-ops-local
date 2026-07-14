# Checkpoint 2 — Permission Matrix

**Date:** 2026-07-14
**Status:** Implemented

---

## Roles

| Role | Description |
|------|-------------|
| **Owner** | Full access including billing, deletion, user management |
| **Administrator** | Manage org, members, settings, integrations |
| **Finance Manager** | Confirm matches, allocate, refund, import, post fees, send messages |
| **Reconciliation Operator** | Confirm/reject matches, allocate, generate receipts, send messages |
| **Viewer** | View-only access to all data, no mutations |
| **Auditor** | View all data + audit history + generate receipts, no mutations |

---

## Permission Matrix

| Permission | Owner | Admin | Finance Manager | Operator | Viewer | Auditor |
|-----------|:-----:|:-----:|:--------------:|:--------:|:------:|:-------:|
| `payments.view` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `payments.import` | ✓ | ✓ | ✓ | ✗ | ✗ | ✗ |
| `payments.reconcile` | ✓ | ✓ | ✓ | ✓ | ✗ | ✗ |
| `allocations.confirm` | ✓ | ✓ | ✓ | ✓ | ✗ | ✗ |
| `students.view` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `students.manage` | ✓ | ✓ | ✓ | ✗ | ✗ | ✗ |
| `fees.view` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `fees.manage` | ✓ | ✓ | ✓ | ✗ | ✗ | ✗ |
| `refunds.issue` | ✓ | ✓ | ✓ | ✗ | ✗ | ✗ |
| `receipts.generate` | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ |
| `messages.view` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `messages.send` | ✓ | ✓ | ✓ | ✓ | ✗ | ✗ |
| `reports.view` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `audit.view` | ✓ | ✓ | ✓ | ✗ | ✗ | ✓ |
| `integrations.manage` | ✓ | ✓ | ✗ | ✗ | ✗ | ✗ |
| `users.manage` | ✓ | ✓ | ✗ | ✗ | ✗ | ✗ |
| `organisation.manage` | ✓ | ✓ | ✗ | ✗ | ✗ | ✗ |

---

## Implementation

### Server-Side Enforcement

All permission checks happen server-side via:
- `requirePermission(ctx, 'permission.name')` — throws `ForbiddenError` (403) if the context lacks the permission.
- `hasPermission(ctx, 'permission.name')` — returns boolean (for conditional logic).

### Legacy Compatibility

Pre-Checkpoint-2 routes that call `requireRole(ctx, 'accountant')` are mapped:
- `owner` → requires `users.manage`
- `admin` → requires `organisation.manage`
- `accountant` / `finance_manager` → requires `payments.reconcile`
- `reviewer` / `operator` → requires `allocations.confirm`
- `read_only` / `viewer` → always passes (any authenticated user)
- `auditor` → fails all mutation checks (no permissions to mutate)

### Frontend

The frontend may hide unavailable actions (e.g., a Viewer doesn't see the "Confirm allocation" button), but hidden buttons are NOT security. Every mutating API route enforces permissions server-side.
