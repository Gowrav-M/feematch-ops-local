/**
 * Invitation + Password Reset tests.
 *
 * Verifies the full lifecycle:
 *  - Invitation creation returns a single-use token (admin+ only).
 *  - Invitation acceptance creates a user + membership.
 *  - Expired invitations are rejected.
 *  - Reused (already-accepted) invitations are rejected.
 *  - Password reset request always returns 200 (no email enumeration).
 *  - Password reset with a valid token changes the password.
 *  - Expired reset tokens are rejected.
 *  - Reused reset tokens are rejected.
 *
 * Uses the test database directly (for token insertion / verification)
 * AND the test HTTP server (for the API routes).
 */
import { describe, it, expect, beforeAll } from 'vitest'
import bcrypt from 'bcryptjs'
import crypto from 'crypto'
import { testDb, loginViaNextAuth, fetchWithCookie, DEV_SERVER_URL } from './test-helpers'

function sha256Hex(s: string): string {
  return crypto.createHash('sha256').update(s).digest('hex')
}

const INVITED_EMAIL = `invitee-${Math.floor(Math.random() * 1e9)}@test.feematch.in`

describe('Invitation flow', () => {
  let ownerCookie: string

  beforeAll(async () => {
    // Login as the demo org owner (admin+).
    const r = await loginViaNextAuth('owner@demo.feematch.in', 'password123', {
      ip: '10.0.1.1',
    })
    ownerCookie = r.cookieHeader
    expect(ownerCookie).toBeTruthy()
  })

  it('admin can create an invitation and receives a raw token', async () => {
    const res = await fetchWithCookie('/api/auth/invite', ownerCookie, {
      method: 'POST',
      body: { email: INVITED_EMAIL, role: 'viewer' },
    })
    expect(res.status).toBe(200)
    const json = (await res.json()) as { token: string; invitationId: string }
    expect(json.token).toBeTruthy()
    expect(json.token.length).toBeGreaterThanOrEqual(64) // 32 bytes hex
    expect(json.invitationId).toBeTruthy()

    // The DB stores only the hash, never the raw token.
    const invitation = await testDb.invitation.findUnique({
      where: { tokenHash: sha256Hex(json.token) },
    })
    expect(invitation).toBeTruthy()
    expect(invitation?.email).toBe(INVITED_EMAIL)
    expect(invitation?.role).toBe('viewer')
    expect(invitation?.acceptedAt).toBeNull()
  })

  it('non-admin cannot create an invitation', async () => {
    // Login as viewer (no users.manage permission).
    const r = await loginViaNextAuth('viewer@demo.feematch.in', 'password123', {
      ip: '10.0.1.2',
    })
    const res = await fetchWithCookie('/api/auth/invite', r.cookieHeader, {
      method: 'POST',
      body: { email: `another-${Date.now()}@test.feematch.in`, role: 'viewer' },
    })
    expect(res.status).toBe(403)
  })

  it('invitation acceptance creates a user + membership', async () => {
    // Create a fresh invitation.
    const inviteRes = await fetchWithCookie('/api/auth/invite', ownerCookie, {
      method: 'POST',
      body: { email: `accept-${Date.now()}@test.feematch.in`, role: 'operator' },
    })
    const inviteJson = (await inviteRes.json()) as { token: string; email: string }
    expect(inviteRes.status).toBe(200)

    // Accept it.
    const acceptRes = await fetch(`${DEV_SERVER_URL}/api/auth/accept-invitation`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.1.3' },
      body: JSON.stringify({
        token: inviteJson.token,
        name: 'Accepted User',
        password: 'newPassword123',
      }),
    })
    expect(acceptRes.status).toBe(200)
    const acceptJson = (await acceptRes.json()) as { userId: string; organizationId: string; role: string }
    expect(acceptJson.userId).toBeTruthy()

    // Verify the user was created.
    const user = await testDb.user.findUnique({
      where: { email: inviteJson.email },
      include: { memberships: true },
    })
    expect(user).toBeTruthy()
    expect(user?.name).toBe('Accepted User')
    expect(user?.passwordHash).toBeTruthy()
    expect(user?.memberships.length).toBeGreaterThanOrEqual(1)
    const m = user?.memberships.find((x) => x.organizationId === acceptJson.organizationId)
    expect(m?.role).toBe('operator')
    expect(m?.active).toBe(true)

    // Verify the invitation is marked accepted.
    const invitation = await testDb.invitation.findUnique({
      where: { tokenHash: sha256Hex(inviteJson.token) },
    })
    expect(invitation?.acceptedAt).toBeTruthy()
    expect(invitation?.acceptedBy).toBe(acceptJson.userId)
  })

  it('expired invitation is rejected', async () => {
    // Insert an invitation with a past expiry directly into the DB.
    const token = crypto.randomBytes(32).toString('hex')
    await testDb.invitation.create({
      data: {
        organizationId: 'org_demo_brightminds',
        email: `expired-${Date.now()}@test.feematch.in`,
        role: 'viewer',
        tokenHash: sha256Hex(token),
        invitedBy: 'seed-admin',
        expiresAt: new Date(Date.now() - 1000), // expired 1s ago
      },
    })

    const res = await fetch(`${DEV_SERVER_URL}/api/auth/accept-invitation`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.1.4' },
      body: JSON.stringify({
        token,
        name: 'Expired User',
        password: 'newPassword123',
      }),
    })
    expect(res.status).toBe(410) // Gone
  })

  it('reused (already-accepted) invitation is rejected', async () => {
    // Create + accept an invitation.
    const inviteRes = await fetchWithCookie('/api/auth/invite', ownerCookie, {
      method: 'POST',
      body: { email: `reuse-${Date.now()}@test.feematch.in`, role: 'viewer' },
    })
    const inviteJson = (await inviteRes.json()) as { token: string }

    const accept1 = await fetch(`${DEV_SERVER_URL}/api/auth/accept-invitation`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.1.5' },
      body: JSON.stringify({
        token: inviteJson.token,
        name: 'Reuse User',
        password: 'newPassword123',
      }),
    })
    expect(accept1.status).toBe(200)

    // Try to accept again — should be rejected (409).
    const accept2 = await fetch(`${DEV_SERVER_URL}/api/auth/accept-invitation`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.1.5' },
      body: JSON.stringify({
        token: inviteJson.token,
        name: 'Reuse User',
        password: 'newPassword123',
      }),
    })
    expect(accept2.status).toBe(409)
  })
})

describe('Password reset flow', () => {
  const RESET_USER_EMAIL = 'resetuser@test.feematch.in'
  let resetUserId: string

  beforeAll(async () => {
    // Ensure a user exists for reset tests.
    const user = await testDb.user.upsert({
      where: { email: RESET_USER_EMAIL },
      update: {
        passwordHash: await bcrypt.hash('oldPassword123', 12),
        active: true,
        sessionVersion: 0,
      },
      create: {
        email: RESET_USER_EMAIL,
        name: 'Reset User',
        passwordHash: await bcrypt.hash('oldPassword123', 12),
        emailVerified: new Date(),
        active: true,
        sessionVersion: 0,
      },
    })
    resetUserId = user.id
    // Give them a membership so audit logging works.
    await testDb.organizationMember
      .upsert({
        where: {
          organizationId_userId: { organizationId: 'org_demo_brightminds', userId: user.id },
        },
        update: { active: true },
        create: {
          organizationId: 'org_demo_brightminds',
          userId: user.id,
          role: 'viewer',
          active: true,
        },
      })
      .catch(() => {})
  })

  it('request-reset always returns 200 (no email enumeration)', async () => {
    // Existing email → 200
    const r1 = await fetch(`${DEV_SERVER_URL}/api/auth/request-reset`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.2.1' },
      body: JSON.stringify({ email: RESET_USER_EMAIL }),
    })
    expect(r1.status).toBe(200)

    // Non-existent email → also 200 (no leak)
    const r2 = await fetch(`${DEV_SERVER_URL}/api/auth/request-reset`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.2.2' },
      body: JSON.stringify({ email: 'nonexistent@test.feematch.in' }),
    })
    expect(r2.status).toBe(200)

    // Verify a PasswordReset row was created for the existing user.
    const resets = await testDb.passwordReset.findMany({
      where: { userId: resetUserId },
      orderBy: { createdAt: 'desc' },
      take: 1,
    })
    expect(resets.length).toBe(1)
    expect(resets[0]!.usedAt).toBeNull()
  })

  it('reset-password with a valid token changes the password and bumps sessionVersion', async () => {
    // Insert a fresh reset token directly.
    const token = crypto.randomBytes(32).toString('hex')
    const tokenHash = sha256Hex(token)
    await testDb.passwordReset.create({
      data: {
        userId: resetUserId,
        tokenHash,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    })
    // Reset sessionVersion to 0 so we can detect the bump.
    await testDb.user.update({
      where: { id: resetUserId },
      data: { sessionVersion: 0, passwordHash: await bcrypt.hash('oldPassword123', 12) },
    })

    const res = await fetch(`${DEV_SERVER_URL}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token, password: 'brandNewPassword123' }),
    })
    expect(res.status).toBe(200)

    // Verify the password hash changed and sessionVersion incremented.
    const user = await testDb.user.findUnique({
      where: { id: resetUserId },
      select: { passwordHash: true, sessionVersion: true },
    })
    expect(user?.sessionVersion).toBe(1)
    const matchesOld = await bcrypt.compare('oldPassword123', user!.passwordHash!)
    expect(matchesOld).toBe(false)
    const matchesNew = await bcrypt.compare('brandNewPassword123', user!.passwordHash!)
    expect(matchesNew).toBe(true)

    // Verify the reset row is marked used.
    const reset = await testDb.passwordReset.findUnique({ where: { tokenHash } })
    expect(reset?.usedAt).toBeTruthy()
  })

  it('expired reset token is rejected', async () => {
    const token = crypto.randomBytes(32).toString('hex')
    await testDb.passwordReset.create({
      data: {
        userId: resetUserId,
        tokenHash: sha256Hex(token),
        expiresAt: new Date(Date.now() - 1000), // expired
      },
    })
    const res = await fetch(`${DEV_SERVER_URL}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token, password: 'anotherNewPassword123' }),
    })
    expect(res.status).toBe(410)
  })

  it('reused reset token is rejected', async () => {
    // Create + use a token.
    const token = crypto.randomBytes(32).toString('hex')
    const tokenHash = sha256Hex(token)
    await testDb.passwordReset.create({
      data: {
        userId: resetUserId,
        tokenHash,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    })
    const r1 = await fetch(`${DEV_SERVER_URL}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token, password: 'firstResetPassword123' }),
    })
    expect(r1.status).toBe(200)

    // Reuse → rejected.
    const r2 = await fetch(`${DEV_SERVER_URL}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token, password: 'secondResetPassword123' }),
    })
    expect(r2.status).toBe(409)
  })
})
