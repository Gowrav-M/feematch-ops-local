/**
 * FeeMatch Ops — generateReceipt command (Checkpoint 3, Command 12).
 *
 * Generates a printable HTML receipt for a confirmed payment. Records an
 * audit event in the same transaction as the receipt-generation audit.
 *
 * Permission: `receipts.generate`.
 *
 * The receipt body is HTML-escaped to prevent XSS via payer/student names
 * (Checkpoint 2 fix C4). The receipt is returned as a string; the API route
 * serves it with `Content-Type: text/html`.
 */
import { Prisma } from '@prisma/client'
import { generateReceiptSchema } from './validation'
import { writeAudit } from './audit'
import { withIdempotency } from './idempotency'
import type { FinancialContext, FinancialResult } from './types'
import { ok, err, toDecimal } from './types'
import { validationError, notFound, stateError } from './errors'

export interface GenerateReceiptResult {
  paymentId: string
  receiptHtml: string
  generatedAt: string
  idempotentReplay?: boolean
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

export async function generateReceipt(
  ctx: FinancialContext,
  rawInput: unknown,
  idempotencyKey?: string,
): Promise<FinancialResult<GenerateReceiptResult>> {
  const parse = generateReceiptSchema.safeParse(rawInput)
  if (!parse.success) {
    return validationError('Invalid receipt payload', parse.error.flatten().fieldErrors as Record<string, string[]>)
  }
  const input = parse.data
  const effectiveKey = idempotencyKey ?? input.idempotencyKey

  return withIdempotency(ctx, effectiveKey, 'generateReceipt', input, async () => {
    try {
      return await ctx.db.$transaction(async (tx) => {
        const payment = await tx.payment.findFirst({
          where: { id: input.paymentId, organizationId: ctx.organizationId },
          include: {
            source: true,
            matches: {
              where: { status: 'confirmed' },
              include: {
                student: { include: { contacts: true, batch: true, branch: true } },
                allocations: { include: { feeInstance: true } },
              },
            },
          },
        })
        if (!payment) return notFound('NOT_FOUND_PAYMENT', `Payment ${input.paymentId} not found`)

        if (payment.status === 'duplicate') {
          return stateError('STATE_PAYMENT_DUPLICATE', 'Cannot generate a receipt for a duplicate payment')
        }

        const org = await tx.organization.findUnique({
          where: { id: ctx.organizationId },
          select: { name: true, city: true, contactPerson: true, timezone: true },
        })
        if (!org) return notFound('NOT_FOUND_ORGANISATION', 'Organisation not found')

        const match = payment.matches[0]
        const student = match?.student
        const allocations = match?.allocations ?? []

        await writeAudit(tx, ctx, {
          commandType: 'generateReceipt',
          entityType: 'payment', entityId: payment.id,
          before: null,
          after: {
            paymentId: payment.id, studentId: student?.id ?? null,
            amount: payment.amount.toString(), status: payment.status,
          },
          amount: toDecimal(payment.amount), idempotencyKey: effectiveKey,
        })

        const html = buildReceiptHtml(payment, org, student, allocations)
        return ok({
          paymentId: payment.id,
          receiptHtml: html,
          generatedAt: new Date().toISOString(),
        })
      })
    } catch (e) {
      if (e instanceof Error && e.message.startsWith('Invariant ')) {
        return err('INVARIANT_VIOLATION', e.message)
      }
      throw e
    }
  })
}

function buildReceiptHtml(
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
  org: { name: string; city: string | null; contactPerson: string | null; timezone: string },
  student: {
    name: string
    studentCode: string
    batch?: { name: string | null } | null
    contacts: { name: string; phone: string; isPrimary: boolean }[]
  } | null,
  allocations: { amount: { toString: () => string }; feeInstance: { description: string } }[]
): string {
  const formattedAmount = '₹' + Number(payment.amount.toString()).toLocaleString('en-IN', { maximumFractionDigits: 2 })
  const paidAt = payment.paidAt.toLocaleString('en-IN', { timeZone: org.timezone })
  const studentName = student ? escapeHtml(student.name) : '—'
  const studentCode = student ? escapeHtml(student.studentCode) : '—'
  const batch = student?.batch?.name ? escapeHtml(student.batch.name) : '—'
  const primaryContact = student?.contacts.find((c) => c.isPrimary) ?? student?.contacts[0]
  const parentName = primaryContact ? escapeHtml(primaryContact.name) : ''
  const parentPhone = primaryContact ? escapeHtml(primaryContact.phone) : ''

  const allocationRows = allocations.map((a) => `
    <tr>
      <td>${escapeHtml(a.feeInstance.description)}</td>
      <td style="text-align:right">₹${Number(a.amount.toString()).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</td>
    </tr>`).join('')

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Receipt — ${escapeHtml(org.name)}</title>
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
  .footer { padding: 20px 32px; background: #f9fafb; border-top: 1px solid #e5e5e5; font-size: 11px; color: #666; }
  @media print { body { background: #fff; padding: 0; } .receipt { box-shadow: none; max-width: 100%; } }
</style>
</head>
<body>
<div class="receipt">
  <div class="header">
    <h1>Payment Receipt</h1>
    <span class="receipt-no">RCPT-${escapeHtml(payment.id.slice(-8).toUpperCase())}</span>
  </div>
  <div class="body">
    <div class="org-info">
      <h2>${escapeHtml(org.name)}</h2>
      <p>${escapeHtml(org.city ?? '')} ${org.contactPerson ? '· ' + escapeHtml(org.contactPerson) : ''}</p>
    </div>
    <div class="grid">
      <div class="field"><div class="label">Receipt Date</div><div class="value">${escapeHtml(paidAt)}</div></div>
      <div class="field"><div class="label">Payment Status</div><div class="value">${escapeHtml(payment.status)}</div></div>
      <div class="field"><div class="label">Student</div><div class="value">${studentName}</div></div>
      <div class="field"><div class="label">Student Code</div><div class="value" style="font-family: monospace">${studentCode}</div></div>
      <div class="field"><div class="label">Payer Name</div><div class="value">${escapeHtml(payment.payerName ?? '—')}</div></div>
      <div class="field"><div class="label">Payment Source</div><div class="value">${escapeHtml(payment.source?.label ?? payment.type)}</div></div>
      <div class="field"><div class="label">UTR / Reference</div><div class="value" style="font-family: monospace">${escapeHtml(payment.utr ?? payment.reference ?? '—')}</div></div>
      <div class="field"><div class="label">Batch</div><div class="value">${batch}</div></div>
    </div>
    <div class="amount-box">
      <span class="label">Amount Received</span>
      <span class="value">${escapeHtml(formattedAmount)}</span>
    </div>
    ${allocations.length > 0 ? `
    <table>
      <thead><tr><th>Allocated To</th><th style="text-align:right">Amount</th></tr></thead>
      <tbody>${allocationRows}</tbody>
    </table>` : ''}
    ${primaryContact ? `
    <div class="field" style="margin-top: 16px">
      <div class="label">Parent / Guardian</div>
      <div class="value">${parentName} · ${parentPhone}</div>
    </div>` : ''}
  </div>
  <div class="footer">
    <p>This receipt is generated by FeeMatch Ops based on a confirmed payment record.</p>
    <p class="note">Screenshots are evidence, not confirmation. This receipt is valid only for confirmed payments.</p>
  </div>
</div>
</body>
</html>`
}
