/**
 * Revocable authentication tests.
 *
 * Verifies that:
 *  - Changing a user's password increments their `sessionVersion`.
 *  - Deactivating a user's membership increments their `sessionVersion`.
 *  - The JWT callback detects a sessionVersion mismatch and invalidates
 *    the session (a pre-change JWT no longer grants access).
 *
 * These tests use the test database directly (for sessionVersion asserts)
 * AND the test HTTP server (for the change-password / deactivation routes
 * and the session-invalidating JWT callback).
 */
import { describe, it, expect, beforeAll } from 'vitest'
import bcrypt from 'bcryptjs'
import {
  testDb,
  loginViaNextAuth,
  fetchWithCookie,
  DEV_SERVER_URL,
} from './test-helpers'

const TEST_USER_EMAIL = 'revocable@test.feematch.in'
const TEST_USER_PASSWORD = 'password123'
let testOrgId: string
let testUserId: string
let testMembershipId: string

async function ensureTestUser(): Promise<void> {
  // Create (or update) a test user + membership in the test DB.
  const org = await testDb.organization.findFirst({ where: { id: 'org_demo_brightminds' } })
  if (!org) throw new Error('test DB not seeded — org_demo_brightminds missing')
  testOrgId = org.id

  const passwordHash = await bcrypt.hash(TEST_USER_PASSWORD, 12)
  const user = await testDb.user.upsert({
    where: { email: TEST_USER_EMAIL },
    update: { passwordHash, active: true, sessionVersion: 0 },
    create: {
      email: TEST_USER_EMAIL,
      name: 'Revocable Test User',
      passwordHash,
      emailVerified: new Date(),
      active: true,
      sessionVersion: 0,
    },
  })
  testUserId = user.id

  // Ensure the user has an owner membership in the demo org.
  const membership = await testDb.organizationMember.upsert({
    where: { organizationId_userId: { organizationId: testOrgId, userId: testUserId } },
    update: { role: 'owner', active: true },
    create: {
      organizationId: testOrgId,
      userId: testUserId,
      role: 'owner',
      active: true,
    },
  })
  testMembershipId = membership.id
}

describe('Revocable authentication', () => {
  beforeAll(async () => {
    await ensureTestUser()
  })

  it('changing password increments sessionVersion in the DB', async () => {
    // Reset sessionVersion to a known value.
    await testDb.user.update({
      where: { id: testUserId },
      data: { sessionVersion: 0 },
    })
    // Login to get a session.
    const { cookieHeader } = await loginViaNextAuth(TEST_USER_EMAIL, TEST_USER_PASSWORD, {
      ip: '10.0.0.10',
    })
    expect(cookieHeader).toBeTruthy()

    // Change the password via the API.
    const res = await fetchWithCookie('/api/auth/change-password', cookieHeader, {
      method: 'POST',
      body: {
        currentPassword: TEST_USER_PASSWORD,
        newPassword: 'newPassword456',
      },
    })
    expect(res.status).toBe(200)
    const json = (await res.json()) as { sessionVersion: number }
    expect(json.sessionVersion).toBe(1)

    // Verify the DB reflects the increment.
    const user = await testDb.user.findUnique({
      where: { id: testUserId },
      select: { sessionVersion: true, passwordHash: true },
    })
    expect(user?.sessionVersion).toBe(1)
    // The new password hash differs from the old hash.
    const oldHash = await bcrypt.hash(TEST_USER_PASSWORD, 12)
    expect(user?.passwordHash).not.toBe(oldHash)

    // Restore the password for subsequent tests.
    await testDb.user.update({
      where: { id: testUserId },
      data: { passwordHash: await bcrypt.hash(TEST_USER_PASSWORD, 12) },
    })
  })

  it('deactivating a user membership increments sessionVersion', async () => {
    // Reset state.
    await testDb.user.update({
      where: { id: testUserId },
      data: { sessionVersion: 0 },
    })
    await testDb.organizationMember.update({
      where: { id: testMembershipId },
      data: { active: true },
    })

    // We need a SECOND user with admin privileges to perform the deactivation
    // (the route forbids self-deactivation). Use the seeded finance_manager.
    const admin = await testDb.user.findUnique({
      where: { email: 'owner@demo.feematch.in' },
    })
    if (!admin) throw new Error('seeded owner not found')
    // Make the test user a finance_manager (so owner can deactivate them).
    await testDb.organizationMember.update({
      where: { id: testMembershipId },
      data: { role: 'finance_manager' },
    })

    const { cookieHeader } = await loginViaNextAuth('owner@demo.feematch.in', 'password123', {
      ip: '10.0.0.11',
    })
    expect(cookieHeader).toBeTruthy()

    const res = await fetchWithCookie(
      `/api/admin/members/${testMembershipId}/deactivate`,
      cookieHeader,
      { method: 'POST' }
    )
    expect(res.status).toBe(200)
    const json = (await res.json()) as { sessionVersion: number }
    expect(json.sessionVersion).toBe(1)

    // Verify DB.
    const user = await testDb.user.findUnique({
      where: { id: testUserId },
      select: { sessionVersion: true },
    })
    expect(user?.sessionVersion).toBe(1)

    const membership = await testDb.organizationMember.findUnique({
      where: { id: testMembershipId },
      select: { active: true },
    })
    expect(membership?.active).toBe(false)

    // Restore for subsequent tests.
    await testDb.organizationMember.update({
      where: { id: testMembershipId },
      data: { active: true, role: 'owner' },
    })
    await testDb.user.update({
      where: { id: testUserId },
      data: { sessionVersion: 0 },
    })
  })

  it('JWT callback detects sessionVersion mismatch and invalidates the session', async () => {
    // Reset state.
    await testDb.user.update({
      where: { id: testUserId },
      data: { sessionVersion: 0, passwordHash: await bcrypt.hash(TEST_USER_PASSWORD, 12) },
    })
    await testDb.organizationMember.update({
      where: { id: testMembershipId },
      data: { active: true, role: 'owner' },
    })

    // 1. Login → JWT issued with sessionVersion=0
    const { cookieHeader } = await loginViaNextAuth(TEST_USER_EMAIL, TEST_USER_PASSWORD, {
      ip: '10.0.0.12',
    })
    expect(cookieHeader).toBeTruthy()

    // 2. Verify the session works.
    const okRes = await fetchWithCookie('/api/session', cookieHeader)
    expect(okRes.status).toBe(200)

    // 3. Increment sessionVersion directly in the DB (simulating password
    //    change from another device, or admin deactivation).
    await testDb.user.update({
      where: { id: testUserId },
      data: { sessionVersion: { increment: 1 } },
    })

    // 4. The OLD cookie (with sessionVersion=0) should now be rejected.
    //    The JWT callback re-validates on every request and detects the
    //    version mismatch → returns an empty token → /api/session → 401.
    const badRes = await fetchWithCookie('/api/session', cookieHeader)
    expect(badRes.status).toBe(401)
  })
})
