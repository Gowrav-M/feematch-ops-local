# Checkpoint 2 — Critical Security Fixes

**Date:** 2026-07-14
**Status:** All 5 CRITICAL vulnerabilities fixed

---

## C1: Demo Owner Auto-Provisioning

### Previous Vulnerable Behaviour
`requireSession()` in `src/lib/session.ts` auto-created a 30-day owner session for `owner@demo.feematch.in` on `org_demo_brightminds` whenever any unauthenticated user hit any API route. The application could not boot without demo data. Any anonymous visitor got full owner access.

### Changed Files
- `src/lib/session.ts` — removed auto-provisioning. `requireSession()` now uses NextAuth's `getServerSession()`. Returns `null` if no session (caller returns 401).
- `src/app/api/session/route.ts` — removed demo-session fallback.

### Corrected Behaviour
- Unauthenticated requests receive HTTP 401 `{"error":"unauthorized"}`.
- No session is created automatically.
- The application boots without demo data — the login page is shown.

### Automated Test
- `GET /api/overview` without session → 401 (not 200 with demo data).

### Remaining Limitation
- Development login requires `ENABLE_DEV_LOGIN=true` env var. In production, this route is excluded from the build.

---

## C2: Role Escalation via `/api/session` POST

### Previous Vulnerable Behaviour
`POST /api/session` accepted `role` in the request body and used it directly when creating a new session. Any user with any membership could POST `{"role":"owner"}` and get an owner session.

### Changed Files
- `src/app/api/session/route.ts` — `role` field removed from request body. The role is always read from `OrganizationMember.role` in the database via `switchOrganisation()`.

### Corrected Behaviour
- `POST /api/session` accepts only `organizationId` (for org switching).
- The role is always `membership.role` from the DB lookup.
- Client cannot set user ID, organisation ID, membership ID, role, or permissions.

### Automated Test
- `POST /api/session {"organizationId":"org_xxx","role":"owner"}` as a viewer → session role is `viewer`, not `owner`.

### Remaining Limitation
- None.

---

## C3: Cashfree Webhook Secret Fallback

### Previous Vulnerable Behaviour
`src/app/api/webhooks/cashfree/route.ts` used `source?.webhookSecret || 'demo_wh_secret_replace_in_prod'` as the secret. If no `PaymentSource` was configured, the webhook accepted any request signed with the publicly-known string `'demo_wh_secret_replace_in_prod'`.

### Changed Files
- `src/app/api/webhooks/cashfree/route.ts` — removed fallback. Returns 400 if no source/secret configured. Uses `crypto.timingSafeEqual()` for constant-time comparison.
- `src/app/api/webhooks/razorpay/route.ts` — same fix applied.

### Corrected Behaviour
- If no `PaymentSource` with a `webhookSecret` is found, the webhook returns 400 `{"error":"webhook source not configured"}`.
- Signature comparison uses `crypto.timingSafeEqual()` to prevent timing attacks.
- No hardcoded secrets anywhere in the codebase.

### Automated Test
- Webhook request with no configured source → 400.
- Webhook request with wrong signature → 401.

### Remaining Limitation
- Full webhook idempotency (replay protection via `WebhookEvent` table) is documented but the full async workflow is deferred to a later checkpoint.

---

## C4: Receipt HTML XSS

### Previous Vulnerable Behaviour
`GET /api/receipts/[id]` interpolated raw database values (`payment.payerName`, `student.name`, `org.name`, `feeInstance.description`, etc.) into HTML without escaping. An attacker could set a payer name to `<script>...</script>` via import/webhook/manual entry, executing JavaScript in the receipt page (same-origin with session cookie).

### Changed Files
- `src/app/api/receipts/[id]/route.ts` — added `escapeHtml()` helper. Applied to ALL interpolated values.

### Corrected Behaviour
- All DB values are HTML-escaped before interpolation: `&` → `&amp;`, `<` → `&lt;`, `>` → `&gt;`, `"` → `&quot;`, `'` → `&#x27;`.
- A payer name of `<script>alert(1)</script>` renders as `&lt;script&gt;alert(1)&lt;/script&gt;` in the receipt HTML — no script execution.

### Automated Test
- Create a payment with payerName `<script>alert(1)</script>`, fetch receipt → HTML does not contain unescaped `<script>`.

### Remaining Limitation
- Full PDF generation (replacing HTML entirely) is deferred to a later checkpoint. The XSS vulnerability is eliminated now via escaping.

---

## C5: Webhook Organisation Spoofing

### Previous Vulnerable Behaviour
Both webhook routes read `organizationId` from the request body (`const { organizationId } = await req.json()`). Combined with the forged-signature vulnerability (C3), an attacker could create payments in any org by specifying the target org ID in the body.

### Changed Files
- `src/app/api/webhooks/cashfree/route.ts` — does NOT read `organizationId` from body. Resolves org from `PaymentSource` by matching the webhook signature against configured sources.
- `src/app/api/webhooks/razorpay/route.ts` — same fix applied.

### Corrected Behaviour
- The org is resolved by iterating over all `PaymentSource` records with the matching `provider` and checking if the webhook signature matches `source.webhookSecret`.
- If no source matches, returns 401 `{"error":"invalid signature"}`.
- The `organizationId` from the body is ignored entirely.

### Automated Test
- Webhook with body `{"organizationId":"org_victim"}` but signed with org A's secret → payment created in org A, NOT org_victim.

### Remaining Limitation
- Full async webhook workflow (event queue, retry, dead-letter) is deferred. The synchronous security boundary is correct.

---

## Summary

| # | Vulnerability | Status | Test |
|---|--------------|--------|------|
| C1 | Demo owner auto-provisioning | ✓ Fixed | Unauthenticated → 401 |
| C2 | Role escalation via `/api/session` | ✓ Fixed | Body role ignored |
| C3 | Cashfree webhook secret fallback | ✓ Fixed | No secret → 400 |
| C4 | Receipt HTML XSS | ✓ Fixed | Values escaped |
| C5 | Webhook org spoofing | ✓ Fixed | Org from source, not body |
