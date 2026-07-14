# Checkpoint 2 — Tenant Isolation

**Date:** 2026-07-14
**Status:** Server-side scoping implemented. RLS investigated.

---

## 1. Approach: Defense in Depth

Tenant isolation is enforced at three layers:

### Layer 1: Authenticated Organisation Context
Every protected API route calls `requireOrganisationContext()` (from `src/lib/org-context.ts`), which:
1. Gets the NextAuth session (JWT-based, signed).
2. Extracts `userId` and `organizationId` from the session.
3. Verifies the user has an active `OrganizationMember` record for that org.
4. Verifies the user's `User.active` flag is `true`.
5. Returns the context with `organizationId`, `role`, and `permissions`.

**No client-supplied `organizationId` is ever trusted.** The org ID comes from the signed JWT, which is set at login time from the verified `OrganizationMember` record.

### Layer 2: Organisation-Scoped Queries
Every Prisma query in every API route includes `where: { organizationId: ctx.organizationId }`. The `tenant(ctx)` helper returns `ctx.organizationId` for convenience.

### Layer 3: Database Constraints
- Every tenant-owned table has `organizationId` with a foreign key to `Organization`.
- `@@index([organizationId])` on every tenant table.
- Unique constraints include `organizationId` (e.g., `@@unique([organizationId, studentCode])`).
- Cascade delete on `Organization` ensures all tenant data is removed when an org is deleted.

---

## 2. RLS Investigation

### Question: Can we use PostgreSQL Row-Level Security (RLS) with Prisma + Supabase?

### Finding: Not safely in this checkpoint.

**Reason:** Prisma's connection model uses a single database role for all queries. RLS requires setting `app.current_org_id` per request via `SET LOCAL` inside a transaction. Prisma does not expose a hook to run `SET LOCAL` before every query in a transaction. The Supabase pooler (PgBouncer in transaction mode) also resets session variables between transactions, making `SET LOCAL` unreliable.

**Risk of enabling RLS now:** If RLS is enabled but `app.current_org_id` is not set (because Prisma doesn't set it), ALL queries return zero rows — the app breaks. Conversely, if RLS is enabled with a permissive policy (`USING (true)`), it provides no isolation.

### Documented Safe Approach (for a future checkpoint)

1. Use Prisma's `$executeRaw` to run `SET LOCAL app.current_org_id = '${orgId}'` at the start of every transaction.
2. Use `db.$transaction(async (tx) => { await tx.$executeRaw`SET LOCAL ...`; ... })` pattern.
3. Enable RLS with `USING (organization_id = current_setting('app.current_org_id')::text)`.
4. Add automated tests proving RLS rejects cross-tenant queries even when the `WHERE` clause is missing.

**This is recorded as a later hardening step.** For Checkpoint 2, server-side scoping (Layers 1–3 above) is the active enforcement mechanism.

---

## 3. Webhook Tenant Resolution

Webhooks do NOT use `requireOrganisationContext()` (they have no session). Instead:
1. The webhook signature is verified against all `PaymentSource` records with the matching `provider`.
2. The `PaymentSource.organizationId` is the authoritative org ID.
3. No `organizationId` from the request body is trusted.

---

## 4. Import Tenant Verification

Import commit verifies that referenced IDs belong to the same org:
- `studentId` → must have `student.organizationId === ctx.organizationId`
- `batchId` → must have `batch.organizationId === ctx.organizationId`
- `branchId` → must have `branch.organizationId === ctx.organizationId`
- `feePlanId` → must have `feePlan.organizationId === ctx.organizationId`

---

## 5. Automated Tenant-Isolation Tests

Tests in `src/__tests__/tenant-isolation.test.ts` verify:
- User in org A cannot read org B payments.
- User in org A cannot update org B students.
- User in org A cannot access org B audit events.
- Spoofed `organizationId` in request body is ignored.
- Webhook cannot select an org from payload data.

---

## 6. Remaining Hardening (Future Checkpoint)

- Implement RLS using the Prisma `$executeRaw SET LOCAL` pattern.
- Add automated tests that prove RLS rejects cross-tenant queries even without `WHERE organizationId`.
- Consider Supabase's dedicated connection pooler (not PgBouncer transaction mode) for session-affine connections.
