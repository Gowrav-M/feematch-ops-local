/**
 * Receipt XSS regression tests.
 *
 * Creates a payment with hostile values in every interpolated field:
 *   - payerName
 *   - student.name
 *   - organization.name
 *   - feeInstance.description
 *
 * Fetches the receipt HTML and verifies:
 *   - NO unescaped `<script>`, `<img`, `<svg`, `onerror=`, `onload=` in output
 *   - The values ARE present but HTML-escaped (`&lt;script&gt;` etc.)
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import bcrypt from 'bcryptjs'
import {
  testDb,
  loginViaNextAuth,
  fetchWithCookie,
  DEV_SERVER_URL,
} from './test-helpers'

const HOSTILE_ORG_NAME = `"><script>alert(document.cookie)</script>`
const HOSTILE_PAYER_NAME = `<script>alert('xss')</script>`
const HOSTILE_STUDENT_NAME = `<img src=x onerror=alert(1)>`
const HOSTILE_FEE_DESCRIPTION = `<svg/onload=alert(1)>`

describe('Receipt XSS', () => {
  let hostileOrgId: string
  let hostileUserId: string
  let hostilePaymentId: string
  let cookie: string

  beforeAll(async () => {
    // 1. Create a hostile-named org.
    const org = await testDb.organization.create({
      data: {
        name: HOSTILE_ORG_NAME,
        city: 'Test',
        isDemo: false,
      },
    })
    hostileOrgId = org.id

    // 2. Create a user with an owner membership in the hostile org.
    const passwordHash = await bcrypt.hash('password123', 12)
    const user = await testDb.user.create({
      data: {
        email: `xss-${Date.now()}@test.feematch.in`,
        name: 'XSS Test Owner',
        passwordHash,
        emailVerified: new Date(),
        active: true,
      },
    })
    hostileUserId = user.id
    await testDb.organizationMember.create({
      data: {
        organizationId: hostileOrgId,
        userId: user.id,
        role: 'owner',
        active: true,
      },
    })

    // 3. Create a student with a hostile name.
    const student = await testDb.student.create({
      data: {
        organizationId: hostileOrgId,
        studentCode: `XSS-${Date.now()}`,
        name: HOSTILE_STUDENT_NAME,
        active: true,
      },
    })
    await testDb.studentContact.create({
      data: {
        organizationId: hostileOrgId,
        studentId: student.id,
        relation: 'parent',
        name: 'Test Parent',
        phone: '+919999900000',
        isPrimary: true,
      },
    })

    // 4. Create a fee instance with a hostile description.
    const feeInstance = await testDb.feeInstance.create({
      data: {
        organizationId: hostileOrgId,
        studentId: student.id,
        description: HOSTILE_FEE_DESCRIPTION,
        amount: 6000,
        dueDate: new Date(),
        status: 'due',
      },
    })

    // 5. Create a payment with a hostile payerName.
    const payment = await testDb.payment.create({
      data: {
        organizationId: hostileOrgId,
        type: 'manual',
        amount: 6000,
        payerName: HOSTILE_PAYER_NAME,
        paidAt: new Date(),
        status: 'matched',
      },
    })
    hostilePaymentId = payment.id

    // 6. Create a confirmed match + allocation.
    const match = await testDb.paymentMatch.create({
      data: {
        organizationId: hostileOrgId,
        paymentId: payment.id,
        studentId: student.id,
        status: 'confirmed',
        confirmedAt: new Date(),
      },
    })
    await testDb.paymentAllocation.create({
      data: {
        organizationId: hostileOrgId,
        paymentId: payment.id,
        paymentMatchId: match.id,
        feeInstanceId: feeInstance.id,
        amount: 6000,
      },
    })

    // 7. Login as the hostile org owner.
    const r = await loginViaNextAuth(user.email!, 'password123', { ip: '10.0.50.1' })
    cookie = r.cookieHeader
    expect(cookie).toBeTruthy()
  }, 60000)

  afterAll(async () => {
    // Clean up all hostile test data.
    await testDb.paymentAllocation.deleteMany({
      where: { organizationId: hostileOrgId },
    }).catch(() => {})
    await testDb.paymentMatch.deleteMany({
      where: { organizationId: hostileOrgId },
    }).catch(() => {})
    await testDb.feeInstance.deleteMany({
      where: { organizationId: hostileOrgId },
    }).catch(() => {})
    await testDb.studentContact.deleteMany({
      where: { organizationId: hostileOrgId },
    }).catch(() => {})
    await testDb.student.deleteMany({
      where: { organizationId: hostileOrgId },
    }).catch(() => {})
    await testDb.payment.deleteMany({
      where: { organizationId: hostileOrgId },
    }).catch(() => {})
    await testDb.auditLog.deleteMany({
      where: { organizationId: hostileOrgId },
    }).catch(() => {})
    await testDb.organizationMember.deleteMany({
      where: { organizationId: hostileOrgId },
    }).catch(() => {})
    await testDb.organization.delete({ where: { id: hostileOrgId } }).catch(() => {})
    await testDb.user.delete({ where: { id: hostileUserId } }).catch(() => {})
  })

  it('receipt HTML contains no unescaped hostile markup', async () => {
    const res = await fetchWithCookie(`/api/receipts/${hostilePaymentId}`, cookie)
    expect(res.status).toBe(200)
    const html = await res.text()

    // NO unescaped dangerous tokens.
    // We check for the raw sequences that would execute if rendered.
    expect(html).not.toContain('<script>alert(\'xss\')</script>')
    expect(html).not.toContain('<script>alert(document.cookie)</script>')
    expect(html).not.toMatch(/<img\s+src=x\s+onerror=alert\(1\)>/i)
    expect(html).not.toMatch(/<svg\/onload=alert\(1\)>/i)

    // No raw onerror= / onload= attributes (they'd only appear inside an
    // un-escaped tag; escaped text would have &lt;...&gt;).
    // We exclude the legitimate inline `onclick="window.print()"` button.
    const withoutPrint = html.replace(/onclick="window\.print\(\)"/g, '')
    expect(withoutPrint).not.toMatch(/onerror=/i)
    expect(withoutPrint).not.toMatch(/onload=/i)
  })

  it('hostile values ARE present but HTML-escaped', async () => {
    const res = await fetchWithCookie(`/api/receipts/${hostilePaymentId}`, cookie)
    expect(res.status).toBe(200)
    const html = await res.text()

    // payerName escaped: &lt;script&gt;alert(&#39;xss&#39;)&lt;/script&gt;
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain('alert(') // the word "alert" is fine — it's inside escaped text

    // student.name escaped: &lt;img src=x onerror=alert(1)&gt;
    expect(html).toContain('&lt;img')

    // org.name escaped: &quot;&gt;&lt;script&gt;
    expect(html).toContain('&lt;script&gt;alert(document.cookie)&lt;/script&gt;')

    // feeInstance.description escaped: &lt;svg/onload=alert(1)&gt;
    expect(html).toContain('&lt;svg')
  })

  it('receipt has text/html content type', async () => {
    const res = await fetchWithCookie(`/api/receipts/${hostilePaymentId}`, cookie)
    const ct = res.headers.get('content-type') || ''
    expect(ct).toMatch(/text\/html/)
  })
})
