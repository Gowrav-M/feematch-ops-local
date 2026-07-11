/** Frontend fetch helpers + shared types. */

export type Role = 'owner' | 'admin' | 'accountant' | 'reviewer' | 'read_only'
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

export const inr = (n: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n || 0)

export const fmtDate = (d: string | Date) =>
  new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })

export const fmtDateTime = (d: string | Date) =>
  new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export function statusColor(status: string): string {
  const map: Record<string, string> = {
    matched: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    confirmed: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    paid: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    delivered: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    read: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    partial: 'bg-amber-100 text-amber-800 border-amber-200',
    overdue: 'bg-red-100 text-red-800 border-red-200',
    unresolved: 'bg-orange-100 text-orange-800 border-orange-200',
    open: 'bg-red-100 text-red-800 border-red-200',
    critical: 'bg-red-100 text-red-800 border-red-200',
    high: 'bg-orange-100 text-orange-800 border-orange-200',
    medium: 'bg-amber-100 text-amber-800 border-amber-200',
    low: 'bg-slate-100 text-slate-700 border-slate-200',
    draft: 'bg-slate-100 text-slate-700 border-slate-200',
    due: 'bg-blue-100 text-blue-800 border-blue-200',
    duplicate: 'bg-purple-100 text-purple-800 border-purple-200',
    refund: 'bg-pink-100 text-pink-800 border-pink-200',
    refunded: 'bg-pink-100 text-pink-800 border-pink-200',
    waived: 'bg-slate-100 text-slate-700 border-slate-200',
    sent: 'bg-blue-100 text-blue-800 border-blue-200',
    queued: 'bg-slate-100 text-slate-700 border-slate-200',
    failed: 'bg-red-100 text-red-800 border-red-200',
    opted_out: 'bg-slate-100 text-slate-700 border-slate-200',
    granted: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    denied: 'bg-red-100 text-red-800 border-red-200',
    pending: 'bg-amber-100 text-amber-800 border-amber-200',
    in_progress: 'bg-blue-100 text-blue-800 border-blue-200',
    resolved: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    closed: 'bg-slate-100 text-slate-700 border-slate-200',
  }
  return map[status] || 'bg-slate-100 text-slate-700 border-slate-200'
}
