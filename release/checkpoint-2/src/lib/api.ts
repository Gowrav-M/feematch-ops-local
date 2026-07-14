/** Frontend fetch helpers + shared types. */

import type { Decimal } from '@prisma/client/runtime/library'

// 6-role system (Checkpoint 2). Old role names are mapped at the API layer
// when reading from the session so existing components keep working.
export type Role =
  | 'owner'
  | 'admin'
  | 'finance_manager'
  | 'operator'
  | 'viewer'
  | 'auditor'
export type ViewKey =
  | 'overview' | 'reconciliation' | 'payments' | 'students' | 'fee-ledger'
  | 'imports' | 'messages' | 'reports' | 'audit' | 'settings' | 'onboarding' | 'analytics'

export interface SessionInfo {
  sessionId: string
  userId: string
  userName: string
  userEmail: string
  organizationId: string
  organizationName: string
  isDemo: boolean
  role: Role
  memberships: { organizationId: string; organizationName: string; role: Role; isDemo: boolean }[]
}

export async function api<T = unknown>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers || {}) },
    credentials: 'same-origin',
  })
  if (!res.ok) {
    let msg = `Request failed (${res.status})`
    try { const j = await res.json(); msg = j.error || msg } catch { /* noop */ }
    throw new Error(msg)
  }
  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

/** Indian Rupee formatting with tabular numerals — e.g. ₹1,24,500.
 *  Accepts Prisma Decimal, number, or string (Postgres NUMERIC boundary helper).
 *  The `amount?.toNumber` guard handles `null` (which is `typeof === 'object'`)
 *  without crashing on `.toNumber()` of a non-Decimal. */
export function inr(amount: Decimal | number | string | null | undefined): string {
  if (amount === null || amount === undefined) return '₹0'
  const n = typeof amount === 'object' && amount?.toNumber ? amount.toNumber() : Number(amount)
  if (!isFinite(n) || isNaN(n)) return '₹0'
  return '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 0 })
}

/** Plain number with Indian grouping — e.g. 1,24,500 (no ₹ symbol) */
export function inrNum(amount: Decimal | number | string | null | undefined): string {
  if (amount === null || amount === undefined) return '0'
  const n = typeof amount === 'object' && amount?.toNumber ? amount.toNumber() : Number(amount)
  if (!isFinite(n) || isNaN(n)) return '0'
  return n.toLocaleString('en-IN', { maximumFractionDigits: 0 })
}

/** Convert a Prisma Decimal / number / string to a JS number for arithmetic.
 *  Use at the Prisma boundary — application code should never do arithmetic
 *  directly on Decimal objects mixed with JS numbers (coercion bugs). */
export function num(amount: Decimal | number | string | null | undefined): number {
  if (amount === null || amount === undefined) return 0
  if (typeof amount === 'number') return amount
  if (typeof amount === 'string') return Number(amount) || 0
  return amount.toNumber()
}

/** Date — e.g. 11 Jul 2026 */
export const fmtDate = (d: string | Date) =>
  new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })

/** Date + time — e.g. 11 Jul 2026, 5:45 PM */
export const fmtDateTime = (d: string | Date) =>
  new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

/** Time ago — e.g. "2h ago", "just now" */
export const timeAgo = (d: string | Date): string => {
  const diff = Date.now() - new Date(d).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  if (days < 30) return `${days}d ago`
  return fmtDate(d)
}

/**
 * Status color mapping — kept for backward compatibility with views
 * that use the old statusColor() function. New code should use StatusBadge.
 */
export function statusColor(status: string): string {
  const map: Record<string, string> = {
    matched: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    confirmed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    delivered: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    read: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    partial: 'bg-amber-50 text-amber-700 border-amber-200',
    overdue: 'bg-red-50 text-red-700 border-red-200',
    unresolved: 'bg-orange-50 text-orange-700 border-orange-200',
    open: 'bg-red-50 text-red-700 border-red-200',
    critical: 'bg-red-50 text-red-700 border-red-200',
    high: 'bg-orange-50 text-orange-700 border-orange-200',
    medium: 'bg-amber-50 text-amber-700 border-amber-200',
    low: 'bg-slate-100 text-slate-600 border-slate-200',
    draft: 'bg-slate-100 text-slate-600 border-slate-200',
    due: 'bg-blue-50 text-blue-700 border-blue-200',
    duplicate: 'bg-purple-50 text-purple-700 border-purple-200',
    refund: 'bg-pink-50 text-pink-700 border-pink-200',
    refunded: 'bg-pink-50 text-pink-700 border-pink-200',
    waived: 'bg-slate-100 text-slate-600 border-slate-200',
    sent: 'bg-blue-50 text-blue-700 border-blue-200',
    queued: 'bg-slate-100 text-slate-600 border-slate-200',
    failed: 'bg-red-50 text-red-700 border-red-200',
    opted_out: 'bg-slate-100 text-slate-600 border-slate-200',
    granted: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    denied: 'bg-red-50 text-red-700 border-red-200',
    pending: 'bg-amber-50 text-amber-700 border-amber-200',
    in_progress: 'bg-blue-50 text-blue-700 border-blue-200',
    resolved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    closed: 'bg-slate-100 text-slate-600 border-slate-200',
    split: 'bg-blue-50 text-blue-700 border-blue-200',
    unmatched: 'bg-amber-50 text-amber-700 border-amber-200',
  }
  return map[status] || 'bg-slate-100 text-slate-600 border-slate-200'
}
