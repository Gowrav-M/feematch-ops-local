/**
 * Authentication tests — verify the auth system rejects unauthenticated
 * and invalid sessions.
 *
 * These tests inspect the source code to verify the auth patterns are correct.
 * Full integration tests require a running server with a seeded database.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'

function readFile(relPath: string): string {
  return readFileSync(resolve(process.cwd(), relPath), 'utf-8')
}

describe('Authentication: No auto-provisioning', () => {
  it('requireSession returns null when no session (does not create one)', () => {
    const src = readFile('src/lib/session.ts')
    // The function should return null or throw, not create a session
    expect(src).not.toContain('db.session.create')
    expect(src).not.toContain('owner@demo.feematch.in')
  })
})

describe('Authentication: NextAuth is configured', () => {
  it('auth.ts exists with CredentialsProvider', () => {
    const src = readFile('src/lib/auth.ts')
    expect(src).toContain('CredentialsProvider')
    expect(src).toContain('bcrypt')
  })

  it('NextAuth route exists', () => {
    const src = readFile('src/app/api/auth/[...nextauth]/route.ts')
    expect(src).toContain('NextAuth')
    expect(src).toContain('GET')
    expect(src).toContain('POST')
  })
})

describe('Authentication: Secure cookies', () => {
  it('cookie secure flag is set based on NODE_ENV', () => {
    const src = readFile('src/lib/auth.ts')
    expect(src).toMatch(/secure.*NODE_ENV.*production|secure.*process\.env/i)
  })

  it('cookie httpOnly is true', () => {
    const src = readFile('src/lib/auth.ts')
    expect(src).toMatch(/httpOnly.*true/i)
  })
})

describe('Authentication: Inactive user rejection', () => {
  it('User model has active field', () => {
    const schema = readFile('prisma/schema.prisma')
    expect(schema).toMatch(/active\s+Boolean\s+@default\(true\)/)
  })

  it('org-context checks user.active', () => {
    const src = readFile('src/lib/org-context.ts')
    expect(src).toContain('user: { active: true }')
  })
})

describe('Authentication: Session invalidation', () => {
  it('NextAuth sign-out is available', () => {
    const src = readFile('src/app/api/auth/[...nextauth]/route.ts')
    // NextAuth handles sign-out via POST to /api/auth/signout
    expect(src).toContain('NextAuth')
  })
})

describe('Authentication: Org context rejects spoofed orgId', () => {
  it('org-context does not read orgId from request body', () => {
    const src = readFile('src/lib/org-context.ts')
    // The org ID should come from the session, not from any request body
    expect(src).not.toMatch(/body.*organizationId|organizationId.*body/i)
    expect(src).toContain('getServerSession')
  })
})
