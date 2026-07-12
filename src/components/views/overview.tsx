'use client'
import { useEffect, useState } from 'react'
import { api, inr, fmtDate, timeAgo, type ViewKey } from '@/lib/api'
import { StatusBadge } from '@/components/shared/status-badge'
import { EmptyState, ErrorState, CardSkeleton } from '@/components/shared/states'
import { Button } from '@/components/ui/button'
import {
  Wallet, CheckCircle2, Clock, FileWarning, ArrowRight, GitCompareArrows, Upload as UploadIcon, ScrollText,
} from 'lucide-react'
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, BarChart, Bar,
} from 'recharts'

interface OverviewData {
  kpis: {
    totalDue: number; confirmedCollected: number; partialCount: number; overdueAmount: number;
    unmatchedAmount: number; unresolvedExceptions: number; reconciliationPct: number; awaitingReview: number;
    studentCount: number; screenshotCount: number;
    creditBalance: number; matchedUnallocated: number; matchedPaymentTotal: number;
  }
  charts: { collectionOverTime: { label: string; collected: number; unmatched: number }[]; matchedVsUnresolved: { name: string; value: number }[]; batchWise: { name: string; collected: number; due: number; remaining: number }[] }
  recentImports: { id: string; type: string; fileName: string | null; status: string; totalRows: number; committedRows: number; createdAt: string }[]
  recentCorrections: { id: string; action: string; entityId: string | null; actorName: string | null; createdAt: string }[]
}

export function OverviewView({ onNavigate }: { onNavigate: (v: ViewKey) => void; onOpenOnboarding?: () => void }) {
  const [data, setData] = useState<OverviewData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const load = () => { setLoading(true); setError(null); api<OverviewData>('/api/overview').then(setData).catch(e => setError(e.message)).finally(() => setLoading(false)) }
  useEffect(load, [])

  if (loading) return (
    <div className="space-y-5">
      <div><div className="h-6 w-28 rounded bg-muted/60 animate-pulse mb-1" /><div className="h-3 w-56 rounded bg-muted/40 animate-pulse" /></div>
      <CardSkeleton count={4} />
    </div>
  )
  if (error) return <ErrorState message={error} onRetry={load} />
  if (!data) return null

  const { kpis: k, charts: c } = data
  const collectionPct = k.totalDue > 0 ? Math.round((k.confirmedCollected / k.totalDue) * 100) : 0
  const outstanding = k.totalDue - k.confirmedCollected
  // Reconciliation breakdown — explicit buckets so operators can see how
  // received money is distributed: allocated to fees, held as credit (over-
  // payment), or still unresolved (unmatched). These three values together
  // with refunds sum to the total unique payment amount.
  const allocated = k.confirmedCollected
  const creditBalance = k.creditBalance ?? 0
  const matchedUnallocated = k.matchedUnallocated ?? 0
  const unmatchedAmount = k.unmatchedAmount

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Overview</h1>
          <p className="text-xs text-muted-foreground mt-0.5">Current fee cycle reconciliation status</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => onNavigate('reconciliation')} className="gap-1.5 text-xs h-7">
          <GitCompareArrows className="h-3 w-3" /> Open Reconciliation
        </Button>
      </div>

      {/* Collection cycle hero — narrative, not 4 equal cards */}
      <div className="rounded-lg border bg-card overflow-hidden">
        <div className="grid lg:grid-cols-[1fr_auto] divide-y lg:divide-y-0 lg:divide-x">
          {/* Left: main figure */}
          <div className="p-5">
            <div className="flex items-baseline gap-3">
              <span className="text-3xl font-semibold tabular-nums tracking-tight">{inr(k.confirmedCollected)}</span>
              <span className="text-sm text-muted-foreground">verified collected</span>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              of <b className="text-foreground tabular-nums">{inr(k.totalDue)}</b> total due · {collectionPct}% collected · {k.studentCount} students
            </p>
            {/* Progress bar — two-tone showing verified vs outstanding */}
            <div className="mt-3 h-1.5 rounded-full bg-muted overflow-hidden flex">
              <div className="h-full bg-emerald-500" style={{ width: `${collectionPct}%` }} />
              <div className="h-full bg-amber-400" style={{ width: `${Math.min(100 - collectionPct, (k.unmatchedAmount / k.totalDue) * 100)}%` }} />
            </div>
            <div className="flex gap-4 mt-2 text-[10px] text-muted-foreground">
              <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Verified</span>
              <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-amber-400" /> Unmatched</span>
              <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/20" /> Outstanding</span>
            </div>
          </div>

          {/* Right: key metrics stacked */}
          <div className="p-5 lg:w-56 space-y-3">
            <div>
              <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Outstanding</p>
              <p className="text-lg font-semibold tabular-nums text-amber-700">{inr(outstanding)}</p>
              <p className="text-[10px] text-muted-foreground">{k.partialCount} partial payments</p>
            </div>
            <div className="pt-2 border-t">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Needs attention</p>
              <p className="text-lg font-semibold tabular-nums text-red-600">{k.unresolvedExceptions}</p>
              <p className="text-[10px] text-muted-foreground">unresolved exceptions</p>
            </div>
          </div>
        </div>
      </div>

      {/* Reconciliation breakdown — explicit buckets so the operator can see
          exactly how received money is distributed. These three values
          together explain the difference between "matched payments" and
          "allocated to fees". */}
      <div className="rounded-lg border bg-card p-4">
        <div className="flex items-baseline justify-between mb-3">
          <div>
            <h2 className="text-sm font-medium">Reconciliation breakdown</h2>
            <p className="text-[10px] text-muted-foreground mt-0.5">How received money is distributed right now</p>
          </div>
          <span className="text-[10px] text-muted-foreground tabular-nums">Matched payments: <b className="text-foreground">{inr(k.matchedPaymentTotal ?? 0)}</b></span>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="rounded-md border border-emerald-200 bg-emerald-50/40 p-3">
            <p className="text-[10px] uppercase tracking-wider text-emerald-700">Allocated</p>
            <p className="text-base font-semibold mt-0.5 tabular-nums text-emerald-700">{inr(allocated)}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">Applied to fee instances</p>
          </div>
          <div className="rounded-md border border-blue-200 bg-blue-50/40 p-3">
            <p className="text-[10px] uppercase tracking-wider text-blue-700">Credit balance</p>
            <p className="text-base font-semibold mt-0.5 tabular-nums text-blue-700">{inr(creditBalance)}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">Overpayment held as credit</p>
          </div>
          <div className="rounded-md border border-amber-200 bg-amber-50/40 p-3">
            <p className="text-[10px] uppercase tracking-wider text-amber-700">Matched, unallocated</p>
            <p className="text-base font-semibold mt-0.5 tabular-nums text-amber-700">{inr(matchedUnallocated)}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">Awaiting fee allocation</p>
          </div>
          <div className="rounded-md border border-red-200 bg-red-50/40 p-3">
            <p className="text-[10px] uppercase tracking-wider text-red-700">Unresolved</p>
            <p className="text-base font-semibold mt-0.5 tabular-nums text-red-700">{inr(unmatchedAmount)}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">{k.unresolvedExceptions} exceptions · {k.awaitingReview} awaiting review</p>
          </div>
        </div>
        <p className="text-[10px] text-muted-foreground mt-2.5 leading-relaxed">
          <b className="text-foreground">Invariant:</b> Allocated + Credit + Matched-unallocated + Unresolved + Refunds = Total unique payment amount. Duplicate payment references are excluded from these totals to prevent double-counting.
        </p>
      </div>

      {/* Reconciliation progress + batch health */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-lg border bg-card p-4">
          <div className="flex items-center justify-between mb-3">
            <div><h2 className="text-sm font-medium">Reconciliation Progress</h2><p className="text-[10px] text-muted-foreground mt-0.5">Payments matched to a student</p></div>
            <p className="text-xl font-semibold tabular-nums">{k.reconciliationPct}%</p>
          </div>
          <div className="h-1.5 rounded-full bg-muted overflow-hidden"><div className="h-full rounded-full bg-foreground transition-all duration-500" style={{ width: `${k.reconciliationPct}%` }} /></div>
          <div className="mt-3 grid grid-cols-4 gap-2">
            {[{ l: 'Students', v: k.studentCount }, { l: 'Screenshots', v: k.screenshotCount }, { l: 'Awaiting', v: k.awaitingReview }, { l: 'Exceptions', v: k.unresolvedExceptions, danger: true }].map(s => (
              <div key={s.l} className="border-l pl-2 first:border-l-0 first:pl-0">
                <p className="text-[9px] text-muted-foreground uppercase tracking-wide">{s.l}</p>
                <p className={`text-sm font-semibold tabular-nums ${s.danger ? 'text-red-600' : ''}`}>{s.v}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <h2 className="text-sm font-medium mb-2">Payment Status</h2>
          <div className="space-y-1.5">
            {c.matchedVsUnresolved.map((m, i) => {
              const total = c.matchedVsUnresolved.reduce((s, x) => s + x.value, 0)
              const pct = total > 0 ? Math.round((m.value / total) * 100) : 0
              const color = i === 0 ? 'bg-emerald-500' : i === 1 ? 'bg-amber-500' : 'bg-red-500'
              return <div key={m.name} className="flex items-center gap-2"><span className={`h-1.5 w-1.5 rounded-full ${color}`} /><span className="text-[11px] text-muted-foreground flex-1">{m.name}</span><span className="text-[11px] font-medium tabular-nums">{m.value}</span><span className="text-[9px] text-muted-foreground tabular-nums w-7 text-right">{pct}%</span></div>
            })}
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-lg border bg-card p-4">
          <h2 className="text-sm font-medium">Collection Trend</h2>
          <p className="text-[10px] text-muted-foreground mb-3">Verified vs unmatched — last 6 months</p>
          <ResponsiveContainer width="100%" height={180}>
            <AreaChart data={c.collectionOverTime}>
              <defs>
                <linearGradient id="gCol" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#059669" stopOpacity={0.15} /><stop offset="95%" stopColor="#059669" stopOpacity={0} /></linearGradient>
                <linearGradient id="gUnm" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#f59e0b" stopOpacity={0.1} /><stop offset="95%" stopColor="#f59e0b" stopOpacity={0} /></linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.90 0 0)" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 9, fill: 'oklch(0.50 0 0)' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 9, fill: 'oklch(0.50 0 0)' }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} axisLine={false} tickLine={false} width={35} />
              <Tooltip formatter={(v: number) => inr(v)} contentStyle={{ fontSize: 10, borderRadius: 4, border: '1px solid oklch(0.90 0 0)' }} />
              <Area type="monotone" dataKey="collected" stroke="#059669" strokeWidth={1.5} fill="url(#gCol)" name="Verified" />
              <Area type="monotone" dataKey="unmatched" stroke="#f59e0b" strokeWidth={1.5} fill="url(#gUnm)" name="Unmatched" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <h2 className="text-sm font-medium">Batch Collection</h2>
          <p className="text-[10px] text-muted-foreground mb-3">Collected vs remaining per batch</p>
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={c.batchWise} layout="vertical" margin={{ left: 5, right: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.90 0 0)" horizontal={false} />
              <XAxis type="number" tick={{ fontSize: 9, fill: 'oklch(0.50 0 0)' }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="name" tick={{ fontSize: 9, fill: 'oklch(0.50 0 0)' }} width={95} axisLine={false} tickLine={false} />
              <Tooltip formatter={(v: number) => inr(v)} contentStyle={{ fontSize: 10, borderRadius: 4, border: '1px solid oklch(0.90 0 0)' }} />
              <Bar dataKey="collected" stackId="a" fill="#059669" />
              <Bar dataKey="remaining" stackId="a" fill="#e2e8f0" radius={[0, 3, 3, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Recent activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-lg border bg-card">
          <div className="flex items-center justify-between px-3 py-2 border-b">
            <h2 className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Recent Imports</h2>
            <button onClick={() => onNavigate('imports')} className="text-[10px] text-muted-foreground hover:text-foreground">View all →</button>
          </div>
          <div className="divide-y">
            {data.recentImports.length === 0 ? <EmptyState icon={UploadIcon} title="No imports" description="Upload a CSV to get started." /> : data.recentImports.slice(0, 4).map(imp => (
              <div key={imp.id} className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-muted/30">
                <div className="min-w-0 flex items-center gap-2"><UploadIcon className="h-3 w-3 text-muted-foreground shrink-0" /><div><p className="text-[11px] font-medium truncate">{imp.fileName || imp.type}</p><p className="text-[9px] text-muted-foreground">{fmtDate(imp.createdAt)} · {imp.committedRows}/{imp.totalRows} rows</p></div></div>
                <StatusBadge status={imp.status} size="sm" />
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-lg border bg-card">
          <div className="flex items-center justify-between px-3 py-2 border-b">
            <h2 className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Recent Activity</h2>
            <button onClick={() => onNavigate('audit')} className="text-[10px] text-muted-foreground hover:text-foreground">View all →</button>
          </div>
          <div className="divide-y">
            {data.recentCorrections.length === 0 ? <EmptyState icon={ScrollText} title="No activity" /> : data.recentCorrections.slice(0, 4).map(a => (
              <div key={a.id} className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-muted/30">
                <div className="min-w-0 flex items-center gap-2"><div className="h-1 w-1 rounded-full bg-emerald-500 shrink-0" /><div><p className="text-[11px] font-medium truncate">{a.action.split('.').pop()?.replace(/_/g, ' ') || a.action}</p><p className="text-[9px] text-muted-foreground">{a.actorName} · {timeAgo(a.createdAt)}</p></div></div>
                <code className="text-[9px] text-muted-foreground font-mono">{a.entityId?.slice(-8) || '—'}</code>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
