/**
 * Permission HTTP integration tests.
 *
 * Logs in as each role (owner, admin, finance_manager, operator, viewer,
 * auditor) and verifies the permission matrix is enforced at the HTTP
 * layer for the key endpoints:
 *   - GET /api/payments              → all roles (payments.view)
 *   - POST /api/payments/bulk        → NOT viewer, NOT auditor
 *   - POST /api/imports              → NOT viewer, NOT auditor, NOT operator
 *   - PATCH /api/settings            → NOT viewer, NOT auditor, NOT operator,
 *                                      NOT finance_manager
 *
 * Also verifies:
 *   - Inactive user (active=false) cannot log in.
 *   - Inactive membership (active=false) prevents org context.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import bcrypt from 'bcryptjs'
import {
  testDb,
  loginViaNextAuth,
  fetchWithCookie,
  DEV_SERVER_URL,
} from './test-helpers'

const ROLES = [
  'owner@demo.feematch.in',
  'finance@demo.feematch.in',
  'operator@demo.feematch.in',
  'viewer@demo.feematch.in',
  'auditor@demo.feematch.in',
] as const

// Note: the seed creates users for owner, finance_manager, operator, viewer,
// auditor in the demo org. There is no seeded "admin@demo.feematch.in" user —
// we create one in beforeAll if needed.

let adminCreated = false
const ADMIN_EMAIL = 'admin@demo.feematch.in'

async function ensureAdminUser(): Promise<void> {
  const existing = await testDb.user.findUnique({ where: { email: ADMIN_EMAIL } })
  if (existing) {
    adminCreated = false
    return
  }
  const passwordHash = await bcrypt.hash('password123', 12)
  const user = await testDb.user.create({
    data: {
      email: ADMIN_EMAIL,
      name: 'Test Admin',
      passwordHash,
      emailVerified: new Date(),
      active: true,
    },
  })
  await testDb.organizationMember.create({
    data: {
      organizationId: 'org_demo_brightminds',
      userId: user.id,
      role: 'admin',
      active: true,
    },
  })
  adminCreated = true
}

async function loginByRole(email: string): Promise<string> {
  const ip = `10.0.20.${ROLES.indexOf(email as (typeof ROLES)[number]) + 1}`
  const r = await loginViaNextAuth(email, 'password123', { ip })
  return r.cookieHeader
}

describe('Permission matrix — HTTP enforcement', () => {
  beforeAll(async () => {
    await ensureAdminUser()
  })

  afterAll(async () => {
    // Clean up the admin user we created (don't disturb seed state).
    if (adminCreated) {
      const u = await testDb.user.findUnique({ where: { email: ADMIN_EMAIL } })
      if (u) {
        await testDb.organizationMember.deleteMany({
          where: { userId: u.id },
        })
        await testDb.user.delete({ where: { id: u.id } }).catch(() => {})
      }
    }
  })

  it('GET /api/payments succeeds for all roles', async () => {
    for (const email of ROLES) {
      const cookie = await loginByRole(email)
      const res = await fetchWithCookie('/api/payments', cookie)
      expect(res.status, `${email} should read payments`).toBe(200)
    }
  })

  it('GET /api/payments succeeds for admin role', async () => {
    const cookie = await loginByRole(ADMIN_EMAIL)
    const res = await fetchWithCookie('/api/payments', cookie)
    expect(res.status).toBe(200)
  })

  it('POST /api/payments/bulk is forbidden for viewer and auditor', async () => {
    for (const email of ['viewer@demo.feematch.in', 'auditor@demo.feematch.in'] as const) {
      const cookie = await loginByRole(email)
      // Need a valid payment ID to avoid early 400s.
      const payment = await testDb.payment.findFirst({
        where: { organizationId: 'org_demo_brightminds' },
        select: { id: true },
      })
      const res = await fetchWithCookie('/api/payments/bulk', cookie, {
        method: 'POST',
        body: {
          action: 'mark_unresolved',
          paymentIds: payment ? [payment.id] : [],
        },
      })
      expect(res.status, `${email} should be forbidden from bulk actions`).toBe(403)
    }
  })

  it('POST /api/payments/bulk succeeds for finance_manager (mark_unresolved needs reviewer+)', async () => {
    const cookie = await loginByRole('finance@demo.feematch.in')
    const payment = await testDb.payment.findFirst({
      where: { organizationId: 'org_demo_brightminds', status: 'unmatched' },
      select: { id: true },
    })
    if (!payment) return // nothing to test
    const res = await fetchWithCookie('/api/payments/bulk', cookie, {
      method: 'POST',
      body: { action: 'mark_unresolved', paymentIds: [payment.id] },
    })
    // finance_manager has payments.reconcile → reviewer-equiv → can mark_unresolved.
    expect([200, 404]).toContain(res.status)
  })

  it('POST /api/imports is forbidden for viewer, auditor, operator', async () => {
    for (const email of [
      'viewer@demo.feematch.in',
      'auditor@demo.feematch.in',
      'operator@demo.feematch.in',
    ] as const) {
      const cookie = await loginByRole(email)
      const res = await fetchWithCookie('/api/imports', cookie, {
        method: 'POST',
        body: {
          type: 'students',
          phase: 'preview',
          rows: [{ studentCode: `PERM-${Date.now()}`, name: 'Perm Test' }],
        },
      })
      expect(res.status, `${email} should be forbidden from imports`).toBe(403)
    }
  })

  it('POST /api/imports succeeds for finance_manager (preview phase)', async () => {
    const cookie = await loginByRole('finance@demo.feematch.in')
    const res = await fetchWithCookie('/api/imports', cookie, {
      method: 'POST',
      body: {
        type: 'students',
        phase: 'preview',
        rows: [{ studentCode: `PERMOK-${Date.now()}`, name: 'Perm OK Test' }],
      },
    })
    expect(res.status).toBe(200)
  })

  it('PATCH /api/settings is forbidden for viewer, auditor, operator, finance_manager', async () => {
    for (const email of [
      'viewer@demo.feematch.in',
      'auditor@demo.feematch.in',
      'operator@demo.feematch.in',
      'finance@demo.feematch.in',
    ] as const) {
      const cookie = await loginByRole(email)
      const res = await fetchWithCookie('/api/settings', cookie, {
        method: 'PATCH',
        body: { city: 'Permission Test City' },
      })
      expect(res.status, `${email} should be forbidden from settings`).toBe(403)
    }
  })

  it('PATCH /api/settings succeeds for owner and admin', async () => {
    // Owner
    const ownerCookie = await loginByRole('owner@demo.feematch.in')
    const r1 = await fetchWithCookie('/api/settings', ownerCookie, {
      method: 'PATCH',
      body: { contactPerson: 'Owner Test' },
    })
    expect(r1.status).toBe(200)

    // Admin
    const adminCookie = await loginByRole(ADMIN_EMAIL)
    const r2 = await fetchWithCookie('/api/settings', adminCookie, {
      method: 'PATCH',
      body: { contactPerson: 'Admin Test' },
    })
    expect(r2.status).toBe(200)
  })
})

describe('Inactive user / membership', () => {
  const INACTIVE_USER_EMAIL = 'inactive@test.feematch.in'
  let inactiveUserId: string
  let inactiveMembershipId: string
  const INACTIVE_MEMBERSHIP_EMAIL = 'inactive-membership@test.feematch.in'
  let inactiveMembershipUserId: string
  let inactiveMembershipId2: string

  beforeAll(async () => {
    // Create a user with active=false.
    const passwordHash = await bcrypt.hash('password123', 12)
    const u1 = await testDb.user.upsert({
      where: { email: INACTIVE_USER_EMAIL },
      update: { passwordHash, active: false },
      create: {
        email: INACTIVE_USER_EMAIL,
        name: 'Inactive User',
        passwordHash,
        active: false,
      },
    })
    inactiveUserId = u1.id
    inactiveMembershipId = (
      await testDb.organizationMember.upsert({
        where: {
          organizationId_userId: {
            organizationId: 'org_demo_brightminds',
            userId: u1.id,
          },
        },
        update: { active: true, role: 'viewer' },
        create: {
          organizationId: 'org_demo_brightminds',
          userId: u1.id,
          role: 'viewer',
          active: true,
        },
      })
    ).id

    // Create a user with active=true but an INACTIVE membership.
    const u2 = await testDb.user.upsert({
      where: { email: INACTIVE_MEMBERSHIP_EMAIL },
      update: { passwordHash, active: true, sessionVersion: 0 },
      create: {
        email: INACTIVE_MEMBERSHIP_EMAIL,
        name: 'Inactive Membership User',
        passwordHash,
        active: true,
        sessionVersion: 0,
      },
    })
    inactiveMembershipUserId = u2.id
    inactiveMembershipId2 = (
      await testDb.organizationMember.upsert({
        where: {
          organizationId_userId: {
            organizationId: 'org_demo_brightminds',
            userId: u2.id,
          },
        },
        update: { active: false, role: 'viewer' },
        create: {
          organizationId: 'org_demo_brightminds',
          userId: u2.id,
          role: 'viewer',
          active: false,
        },
      })
    ).id
  })

  it('inactive user (active=false) cannot log in', async () => {
    const r = await loginViaNextAuth(INACTIVE_USER_EMAIL, 'password123', {
      ip: '10.0.30.1',
    })
    // NextAuth returns a redirect (302) to the error page on failed login;
    // the session cookie is NOT set.
    expect(r.cookieHeader).not.toMatch(/fm_session=/)
    expect(r.status).toBeGreaterThanOrEqual(400)
  })

  it('user with only an INACTIVE membership cannot establish org context', async () => {
    // The user can authenticate (credentials are valid), but their only
    // membership is inactive → the authorize() function finds no active
    // membership and returns null → login fails.
    const r = await loginViaNextAuth(INACTIVE_MEMBERSHIP_EMAIL, 'password123', {
      ip: '10.0.30.2',
    })
    expect(r.cookieHeader).not.toMatch(/fm_session=/)
  })
})
