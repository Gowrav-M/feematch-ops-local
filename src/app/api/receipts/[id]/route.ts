import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOrganisationContext, requirePermission } from '@/lib/org-context'
import { audit, serialize, tenant } from '@/lib/session'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

/**
 * Returns a printable HTML receipt for a confirmed payment.
 * The HTML is designed to be opened in a new tab and printed to PDF via the browser.
 * Only confirmed/matched payments can have receipts.
 *
 * CRITICAL FIX C4 (Checkpoint 2): ALL interpolated DB values are HTML-escaped
 * via `escapeHtml()` to prevent session-hijacking via payer/student names
 * containing `<script>` tags.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {

  const ctx = await requireOrganisationContext()
  requirePermission(ctx, 'receipts.generate')
  const orgId = tenant(ctx)
  const { id } = await params

  const payment = await db.payment.findFirst({
    where: { id, organizationId: orgId },
    include: {
      source: true,
      matches: { where: { status: 'confirmed' }, include: { student: { include: { contacts: true, batch: true, branch: true } }, allocations: { include: { feeInstance: true } } } },
      screenshots: { include: { extracted: true } },
    },
  })
  if (!payment) return NextResponse.json({ error: 'payment not found' }, { status: 404 })

  const org = await db.organization.findUnique({ where: { id: orgId } })
  const match = payment.matches[0]
  const student = match?.student
  const allocations = match?.allocations || []

  // Audit the receipt generation
  await audit(ctx, { action: 'receipt.generate', entityType: 'payment', entityId: payment.id, after: { studentId: student?.id, amount: payment.amount.toString() } })

  const html = generateReceiptHTML(payment, org, student, allocations)
  return new NextResponse(html, {
    headers: { 'content-type': 'text/html; charset=utf-8' },
  })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}

/** Escape a string for safe interpolation into HTML text content or attributes. */
function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return ''
  const s = String(value)
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function generateReceiptHTML(
  payment: {
    id: string
    paidAt: Date
    amount: { toString: () => string }
    status: string
    payerName: string | null
    utr: string | null
    reference: string | null
    type: string
    source?: { label: string | null } | null
  },
  org: { name: string; city: string | null; contactPerson: string | null; timezone: string } | null,
  student: {
    name: string
    studentCode: string
    batch?: { name: string } | null
    contacts: { name: string; phone: string; isPrimary: boolean }[]
  } | null,
  allocations: { amount: { toString: () => string }; feeInstance?: { description: string } | null }[]
): string {
  const date = new Date(payment.paidAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
  const time = new Date(payment.paidAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
  const amount = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(payment.amount.toString()))
  const receiptNo = `RCPT-${escapeHtml(payment.id.slice(-8).toUpperCase())}`
  const primaryContact = student?.contacts.find((c) => c.isPrimary) || student?.contacts[0]

  // EVERY interpolated value below is escaped. Never concatenate raw DB values.
  const allocationsRows = allocations
    .map((a) => {
      const label = escapeHtml(a.feeInstance?.description || 'Fee')
      const amt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(a.amount.toString()))
      return `<tr><td>${label}</td><td style="text-align:right">${escapeHtml(amt)}</td></tr>`
    })
    .join('')

  const orgName = escapeHtml(org?.name)
  const orgCity = escapeHtml(org?.city || '')
  const orgContact = escapeHtml(org?.contactPerson || '')
  const orgTimezone = escapeHtml(org?.timezone || '')
  const paymentStatus = escapeHtml(payment.status)
  const studentName = escapeHtml(student?.name || '—')
  const studentCode = escapeHtml(student?.studentCode || '—')
  const batchName = escapeHtml(student?.batch?.name || '—')
  const payerName = escapeHtml(payment.payerName || '—')
  const sourceLabel = escapeHtml(payment.source?.label || payment.type)
  const utr = escapeHtml(payment.utr || payment.reference || '—')
  const parentName = escapeHtml(primaryContact?.name || '')
  const parentPhone = escapeHtml(primaryContact?.phone || '')

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Receipt ${receiptNo} — ${orgName}</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f5f5f5; padding: 24px; color: #1a1a1a; }
  .receipt { max-width: 600px; margin: 0 auto; background: #fff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.1); }
  .header { background: #059669; color: #fff; padding: 24px 32px; display: flex; justify-content: space-between; align-items: center; }
  .header h1 { font-size: 18px; font-weight: 600; }
  .header .receipt-no { font-size: 12px; opacity: 0.9; font-family: monospace; }
  .body { padding: 32px; }
  .org-info { margin-bottom: 24px; padding-bottom: 20px; border-bottom: 2px solid #f0f0f0; }
  .org-info h2 { font-size: 16px; font-weight: 600; color: #059669; }
  .org-info p { font-size: 12px; color: #666; margin-top: 2px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 24px; }
  .field { font-size: 12px; }
  .field .label { color: #888; text-transform: uppercase; letter-spacing: 0.5px; font-weight: 600; margin-bottom: 2px; }
  .field .value { font-size: 14px; font-weight: 500; }
  .amount-box { background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 6px; padding: 16px; margin: 20px 0; display: flex; justify-content: space-between; align-items: center; }
  .amount-box .label { font-size: 13px; color: #065f46; font-weight: 500; }
  .amount-box .value { font-size: 28px; font-weight: 700; color: #059669; }
  table { width: 100%; border-collapse: collapse; margin: 16px 0; }
  th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; color: #888; font-weight: 600; padding: 8px 0; border-bottom: 1px solid #e5e5e5; }
  td { font-size: 13px; padding: 10px 0; border-bottom: 1px solid #f5f5f5; }
  .status-badge { display: inline-block; background: #d1fae5; color: #065f46; font-size: 11px; font-weight: 600; padding: 3px 10px; border-radius: 12px; text-transform: uppercase; letter-spacing: 0.5px; }
  .footer { padding: 20px 32px; background: #f9fafb; border-top: 1px solid #e5e5e5; font-size: 11px; color: #666; }
  .footer .note { margin-top: 8px; color: #9ca3af; font-style: italic; }
  .actions { text-align: center; margin: 24px 0; }
  .actions button { background: #059669; color: #fff; border: none; padding: 10px 24px; border-radius: 6px; font-size: 14px; font-weight: 500; cursor: pointer; }
  .actions button:hover { background: #047857; }
  @media print {
    body { background: #fff; padding: 0; }
    .receipt { box-shadow: none; max-width: 100%; }
    .actions { display: none; }
  }
</style>
</head>
<body>
<div class="receipt">
  <div class="header">
    <h1>Payment Receipt</h1>
    <span class="receipt-no">${receiptNo}</span>
  </div>
  <div class="body">
    <div class="org-info">
      <h2>${orgName}</h2>
      <p>${orgCity} · ${orgContact} · ${orgTimezone}</p>
    </div>
    <div class="grid">
      <div class="field">
        <div class="label">Receipt Date</div>
        <div class="value">${escapeHtml(date)} · ${escapeHtml(time)}</div>
      </div>
      <div class="field">
        <div class="label">Payment Status</div>
        <div class="value"><span class="status-badge">${paymentStatus}</span></div>
      </div>
      <div class="field">
        <div class="label">Student</div>
        <div class="value">${studentName}</div>
      </div>
      <div class="field">
        <div class="label">Student Code</div>
        <div class="value" style="font-family: monospace">${studentCode}</div>
      </div>
      <div class="field">
        <div class="label">Payer Name</div>
        <div class="value">${payerName}</div>
      </div>
      <div class="field">
        <div class="label">Payment Source</div>
        <div class="value">${sourceLabel}</div>
      </div>
      <div class="field">
        <div class="label">UTR / Reference</div>
        <div class="value" style="font-family: monospace">${utr}</div>
      </div>
      <div class="field">
        <div class="label">Batch</div>
        <div class="value">${batchName}</div>
      </div>
    </div>
    <div class="amount-box">
      <span class="label">Amount Received</span>
      <span class="value">${escapeHtml(amount)}</span>
    </div>
    ${allocations.length > 0 ? `
    <table>
      <thead>
        <tr><th>Allocated To</th><th style="text-align:right">Amount</th></tr>
      </thead>
      <tbody>
        ${allocationsRows}
      </tbody>
    </table>
    ` : ''}
    ${primaryContact ? `
    <div class="field" style="margin-top: 16px">
      <div class="label">Parent / Guardian</div>
      <div class="value">${parentName} · ${parentPhone}</div>
    </div>
    ` : ''}
  </div>
  <div class="footer">
    <p>This receipt is generated by FeeMatch Ops based on a confirmed payment record.</p>
    <p>Source of truth: ${sourceLabel} ${payment.utr ? `· UTR: ${utr}` : ''}</p>
    <p class="note">Screenshots are evidence, not confirmation. This receipt is valid only for confirmed payments.</p>
  </div>
</div>
<div class="actions">
  <button onclick="window.print()">Print / Save as PDF</button>
</div>
</body>
</html>`
}
