/**
 * Security regression tests — verify the 5 critical vulnerabilities are fixed.
 *
 * These tests verify the SOURCE CODE does not contain the vulnerable patterns.
 * They are pure code-inspection tests (no running server needed).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'

function readFile(relPath: string): string {
  return readFileSync(resolve(process.cwd(), relPath), 'utf-8')
}

describe('Security Regression: C1 — No auto-provisioned demo session', () => {
  it('session.ts does not auto-create a demo owner session', () => {
    const src = readFile('src/lib/session.ts')
    // Strip comments to check only active code
    const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
    expect(codeOnly).not.toContain('owner@demo.feematch.in')
    expect(codeOnly).not.toContain('org_demo_brightminds')
    expect(codeOnly).not.toMatch(/db\.session\.create/)
  })

  it('session route does not create demo sessions', () => {
    const src = readFile('src/app/api/session/route.ts')
    const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
    expect(codeOnly).not.toContain('owner@demo.feematch.in')
    expect(codeOnly).not.toContain('org_demo_brightminds')
  })
})

describe('Security Regression: C2 — No role escalation via session route', () => {
  it('session route does not accept role from request body', () => {
    const src = readFile('src/app/api/session/route.ts')
    // The old code used `body.role` or `const { role } = body`
    expect(src).not.toMatch(/body\.role\b/)
    expect(src).not.toMatch(/const\s*\{[^}]*\brole\b[^}]*\}\s*=\s*body/)
  })
})

describe('Security Regression: C3 — No hardcoded webhook secrets', () => {
  it('cashfree webhook has no demo secret fallback in active code', () => {
    const src = readFile('src/app/api/webhooks/cashfree/route.ts')
    // Strip comments — the string may appear in documentation comments
    const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
    expect(codeOnly).not.toContain('demo_wh_secret_replace_in_prod')
  })

  it('razorpay webhook has no demo secret fallback in active code', () => {
    const src = readFile('src/app/api/webhooks/razorpay/route.ts')
    const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
    expect(codeOnly).not.toContain('demo_wh_secret_replace_in_prod')
  })

  it('no hardcoded secrets in active code', () => {
    const files = [
      'src/app/api/webhooks/cashfree/route.ts',
      'src/app/api/webhooks/razorpay/route.ts',
    ]
    for (const f of files) {
      const src = readFile(f)
      const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
      expect(codeOnly).not.toMatch(/secret\s*=\s*['"][a-z_]+['"]/i)
    }
  })
})

describe('Security Regression: C4 — Receipt values are escaped', () => {
  it('receipt route has escapeHtml function', () => {
    const src = readFile('src/app/api/receipts/[id]/route.ts')
    expect(src).toContain('escapeHtml')
  })

  it('receipt route applies escapeHtml to payerName', () => {
    const src = readFile('src/app/api/receipts/[id]/route.ts')
    expect(src).toMatch(/escapeHtml.*payerName/)
  })
})

describe('Security Regression: C5 — Webhook does not trust orgId from body', () => {
  it('cashfree webhook does not read organizationId from body', () => {
    const src = readFile('src/app/api/webhooks/cashfree/route.ts')
    // The old code had `const { organizationId } = body`
    expect(src).not.toMatch(/const\s*\{[^}]*organizationId[^}]*\}\s*=\s*(body|json|parsed)/i)
    // The new code resolves org from PaymentSource
    expect(src).toMatch(/paymentSource/i)
  })

  it('razorpay webhook does not read organizationId from body', () => {
    const src = readFile('src/app/api/webhooks/razorpay/route.ts')
    expect(src).not.toMatch(/const\s*\{[^}]*organizationId[^}]*\}\s*=\s*(body|json|parsed)/i)
  })
})

describe('Security Regression: Build config', () => {
  it('ignoreBuildErrors is not true', () => {
    const src = readFile('next.config.ts')
    expect(src).not.toMatch(/ignoreBuildErrors\s*:\s*true/)
  })
})
