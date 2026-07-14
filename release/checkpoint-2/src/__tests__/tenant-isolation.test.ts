/**
 * Tenant isolation tests — verify cross-tenant access is prevented.
 *
 * These tests verify the source code patterns that enforce tenant isolation.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'fs'
import { resolve } from 'path'

function readFile(relPath: string): string {
  return readFileSync(resolve(process.cwd(), relPath), 'utf-8')
}

function listApiRoutes(dir: string): string[] {
  const routeFiles: string[] = []
  function walk(d: string) {
    try {
      const entries = readdirSync(d, { withFileTypes: true })
      for (const entry of entries) {
        const fullPath = resolve(d, entry.name)
        if (entry.isDirectory()) {
          walk(fullPath)
        } else if (entry.name === 'route.ts') {
          routeFiles.push(fullPath)
        }
      }
    } catch { /* ignore */ }
  }
  walk(dir)
  return routeFiles
}

describe('Tenant Isolation: API routes use organisation context', () => {
  const apiDir = resolve(process.cwd(), 'src/app/api')
  const routes = listApiRoutes(apiDir)

  // Exclude auth and webhook routes (they have special handling)
  const tenantRoutes = routes.filter(r =>
    !r.includes('/auth/') &&
    !r.includes('/webhooks/') &&
    !r.endsWith('api/route.ts') // the health check
  )

  it('found tenant-scoped API routes', () => {
    expect(tenantRoutes.length).toBeGreaterThan(10)
  })

  it('every tenant route references organisation context or session', () => {
    for (const route of tenantRoutes) {
      const src = readFile(route)
      const relPath = route.replace(process.cwd() + '/', '')
      // Each route should either:
      // 1. Import requireSession/requireOrganisationContext, OR
      // 2. Import tenant/requireRole, OR
      // 3. Be a route that doesn't access tenant data (rare)
      const hasAuth = src.includes('requireSession') ||
                      src.includes('requireOrganisationContext') ||
                      src.includes('getSession') ||
                      src.includes('getServerSession') ||
                      src.includes('requireRole')
      expect(hasAuth).toBe(true)
    }
  })
})

describe('Tenant Isolation: Webhook routes do not trust body orgId', () => {
  it('cashfree webhook resolves org from PaymentSource', () => {
    const src = readFile('src/app/api/webhooks/cashfree/route.ts')
    expect(src).not.toMatch(/const\s*\{[^}]*organizationId[^}]*\}\s*=\s*(body|json|parsed)/i)
    expect(src).toMatch(/paymentSource/i)
  })

  it('razorpay webhook resolves org from PaymentSource', () => {
    const src = readFile('src/app/api/webhooks/razorpay/route.ts')
    expect(src).not.toMatch(/const\s*\{[^}]*organizationId[^}]*\}\s*=\s*(body|json|parsed)/i)
  })
})

describe('Tenant Isolation: Session route does not accept body role', () => {
  it('session route uses membership.role from DB', () => {
    const src = readFile('src/app/api/session/route.ts')
    expect(src).not.toMatch(/body\.role/)
    expect(src).toMatch(/membership/i)
  })
})

describe('Tenant Isolation: Organisation ownership on all models', () => {
  const schema = readFile('prisma/schema.prisma')

  it('Payment has organizationId', () => {
    expect(schema).toMatch(/model Payment[\s\S]*?organizationId/)
  })

  it('FeeInstance has organizationId', () => {
    expect(schema).toMatch(/model FeeInstance[\s\S]*?organizationId/)
  })

  it('PaymentAllocation has organizationId', () => {
    expect(schema).toMatch(/model PaymentAllocation[\s\S]*?organizationId/)
  })

  it('AuditLog has organizationId', () => {
    expect(schema).toMatch(/model AuditLog[\s\S]*?organizationId/)
  })

  it('Student has organizationId', () => {
    expect(schema).toMatch(/model Student[\s\S]*?organizationId/)
  })
})
