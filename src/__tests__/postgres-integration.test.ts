/**
 * PostgreSQL integration tests.
 *
 * Connects to TEST_DATABASE_URL, verifies the schema is migrated and
 * seeded correctly, and exercises real SQL constraints (uniqueness,
 * tenant scoping) against PostgreSQL.
 */
import { describe, it, expect } from 'vitest'
import { testDb, TEST_DATABASE_URL } from './test-helpers'

describe('PostgreSQL integration — test database', () => {
  it('connects to the test database (TEST_DATABASE_URL)', () => {
    expect(TEST_DATABASE_URL).toMatch(/^postgresql:\/\//)
    expect(TEST_DATABASE_URL).toContain('feematch_test')
  })

  it('has 2 organizations after seed', async () => {
    const count = await testDb.organization.count()
    expect(count).toBeGreaterThanOrEqual(2)
    const demoOrg = await testDb.organization.findUnique({ where: { id: 'org_demo_brightminds' } })
    const otherOrg = await testDb.organization.findUnique({ where: { id: 'org_other_institute' } })
    expect(demoOrg).toBeTruthy()
    expect(otherOrg).toBeTruthy()
  })

  it('has 6 users after seed (5 demo + 1 sunrise owner)', async () => {
    const count = await testDb.user.count()
    expect(count).toBeGreaterThanOrEqual(6)
  })

  it('has 30 students in the demo org', async () => {
    const count = await testDb.student.count({ where: { organizationId: 'org_demo_brightminds' } })
    expect(count).toBe(30)
  })

  it('has payments in the demo org', async () => {
    const count = await testDb.payment.count({ where: { organizationId: 'org_demo_brightminds' } })
    expect(count).toBeGreaterThanOrEqual(20) // 20 matched + others
  })

  it('has fee instances in the demo org', async () => {
    const count = await testDb.feeInstance.count({
      where: { organizationId: 'org_demo_brightminds' },
    })
    expect(count).toBeGreaterThanOrEqual(30) // at least one per student
  })

  it('tenant-scoped payment query returns only org A payments', async () => {
    const orgA = 'org_demo_brightminds'
    const orgB = 'org_other_institute'
    const aPayments = await testDb.payment.findMany({
      where: { organizationId: orgA },
      select: { organizationId: true },
    })
    expect(aPayments.length).toBeGreaterThan(0)
    // Every returned payment must belong to orgA — never orgB.
    for (const p of aPayments) {
      expect(p.organizationId).toBe(orgA)
      expect(p.organizationId).not.toBe(orgB)
    }
  })

  it('uniqueness constraint on (organizationId, studentCode) rejects duplicates', async () => {
    // The seed creates demo_student_0 with studentCode BM1001 in org_demo_brightminds.
    // Attempting to insert another student with the same code should fail.
    await expect(
      testDb.student.create({
        data: {
          organizationId: 'org_demo_brightminds',
          studentCode: 'BM1001', // duplicate
          name: 'Duplicate Student',
        },
      })
    ).rejects.toThrow()
  })

  it('uniqueness constraint on email rejects duplicate users', async () => {
    await expect(
      testDb.user.create({
        data: {
          email: 'owner@demo.feematch.in', // duplicate
          name: 'Duplicate',
          passwordHash: 'x',
        },
      })
    ).rejects.toThrow()
  })

  it('Decimal money fields preserve exact precision (no float drift)', async () => {
    // Insert a fee instance with a precise decimal amount and verify it
    // round-trips exactly.
    const student = await testDb.student.findFirst({
      where: { organizationId: 'org_demo_brightminds' },
    })
    expect(student).toBeTruthy()
    const fi = await testDb.feeInstance.create({
      data: {
        organizationId: 'org_demo_brightminds',
        studentId: student!.id,
        description: 'Precision test',
        amount: 1234.56,
        dueDate: new Date(),
        status: 'due',
      },
    })
    // Prisma returns a Decimal object; .toString() must be exactly "1234.56".
    expect(fi.amount.toString()).toBe('1234.56')
    // Clean up.
    await testDb.feeInstance.delete({ where: { id: fi.id } })
  })

  it('cascade delete: deleting an org cascades to its members', async () => {
    // Create a throwaway org + member + student.
    const org = await testDb.organization.create({
      data: { name: 'Cascade Test Org', city: 'Test', isDemo: true },
    })
    const user = await testDb.user.create({
      data: { email: `cascade-${Date.now()}@test.feematch.in`, name: 'Cascade User' },
    })
    await testDb.organizationMember.create({
      data: { organizationId: org.id, userId: user.id, role: 'owner' },
    })
    await testDb.student.create({
      data: {
        organizationId: org.id,
        studentCode: 'CASC1',
        name: 'Cascade Student',
      },
    })

    // Delete the org → members + students should cascade.
    await testDb.organization.delete({ where: { id: org.id } })

    const memberCount = await testDb.organizationMember.count({
      where: { organizationId: org.id },
    })
    expect(memberCount).toBe(0)
    const studentCount = await testDb.student.count({
      where: { organizationId: org.id },
    })
    expect(studentCount).toBe(0)
    // Clean up the user (no cascade from org).
    await testDb.user.delete({ where: { id: user.id } }).catch(() => {})
  })

  it('sessionVersion column exists on User with default 0', async () => {
    const user = await testDb.user.create({
      data: {
        email: `sessionver-${Date.now()}@test.feematch.in`,
        name: 'SessionVersion Test',
        passwordHash: 'x',
      },
    })
    expect(user.sessionVersion).toBe(0)
    await testDb.user.delete({ where: { id: user.id } })
  })

  it('Invitation and PasswordReset tables exist', async () => {
    const inv = await testDb.invitation.create({
      data: {
        organizationId: 'org_demo_brightminds',
        email: `inv-table-${Date.now()}@test.feematch.in`,
        role: 'viewer',
        tokenHash: `test-hash-${Date.now()}`,
        invitedBy: 'seed-admin',
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    })
    expect(inv.id).toBeTruthy()
    await testDb.invitation.delete({ where: { id: inv.id } })

    const user = await testDb.user.findFirst()
    expect(user).toBeTruthy()
    const pr = await testDb.passwordReset.create({
      data: {
        userId: user!.id,
        tokenHash: `pr-hash-${Date.now()}`,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    })
    expect(pr.id).toBeTruthy()
    await testDb.passwordReset.delete({ where: { id: pr.id } })
  })
})
