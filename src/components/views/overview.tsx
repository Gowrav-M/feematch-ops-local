'use client'
import { useEffect, useState } from 'react'
import { api, inr, fmtDate, timeAgo, type ViewKey } from '@/lib/api'
import { KpiCard } from '@/components/shared/kpi-card'
import { StatusBadge } from '@/components/shared/status-badge'
import { EmptyState, ErrorState, CardSkeleton } from '@/components/shared/states'
import { Button } from '@/components/ui/button'
import {
  Wallet, CheckCircle2, AlertCircle, Clock, FileWarning,
  ArrowRight, GitCompareArrows, Upload as UploadIcon, ScrollText,
} from 'lucide-react'
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  BarChart, Bar,
} from 'recharts'

interface OverviewData {
  kpis: {
    totalDue: number; confirmedCollected: number; partialCount: number; overdueAmount: number
    unmatchedAmount: number; unresolvedExceptions: number; reconciliationPct: number
    awaitingReview: number; studentCount: number; screenshotCount: number
  }
  charts: {
    collectionOverTime: { label: string; collected: number; unmatched: number }[]
    matchedVsUnresolved: { name: string; value: number }[]
    batchWise: { name: string; collected: number; due: number; remaining: number }[]
  }
  recentImports: { id: string; type: string; fileName: string | null; status: string; totalRows: number; committedRows: number; createdAt: string }[]
  recentCorrections: { id: string; action: string; entityId: string | null; actorName: string | null; createdAt: string }[]
}

export function OverviewView({ onNavigate }: { onNavigate: (v: ViewKey) => void; onOpenOnboarding?: () => void }) {
  const [data, setData] = useState<OverviewData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = () => {
    setLoading(true); setError(null)
    api<OverviewData>('/api/overview')
      .then(setData).catch(e => setError(e.message)).finally(() => setLoading(false))
  }
  useEffect(load, [])

  if (loading) return (
    <div className="space-y-6">
      <div>
        <div className="h-6 w-32 rounded bg-muted/60 animate-pulse mb-1.5" />
        <div className="h-3.5 w-64 rounded bg-muted/40 animate-pulse" />
      </div>
      <CardSkeleton count={4} />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-lg border p-4 space-y-3">
          <div className="h-4 w-40 rounded bg-muted/60 animate-pulse" />
          <div className="h-2 w-full rounded bg-muted/40 animate-pulse" />
        </div>
        <div className="rounded-lg border p-4 space-y-3">
          <div className="h-4 w-28 rounded bg-muted/60 animate-pulse" />
          <div className="h-32 w-full rounded bg-muted/40 animate-pulse" />
        </div>
      </div>
    </div>
  )
  if (error) return <ErrorState message={error} onRetry={load} />
  if (!data) return null

  const { kpis: k, charts: c } = data
  const collectionPct = k.totalDue > 0 ? Math.round((k.confirmedCollected / k.totalDue) * 100) : 0

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Overview</h1>
          <p className="text-xs text-muted-foreground mt-0.5">Current fee cycle reconciliation status</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => onNavigate('reconciliation')} className="gap-1.5 text-xs h-8">
          <GitCompareArrows className="h-3.5 w-3.5" /> Open Reconciliation
        </Button>
      </div>

      {/* Metric strip — compact, scannable */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KpiCard label="Total Due" value={inr(k.totalDue)} icon={Wallet} hint={`${k.studentCount} students`} />
        <KpiCard label="Verified Collected" value={inr(k.confirmedCollected)} icon={CheckCircle2} accent="emerald" hint={`${collectionPct}% of due`} />
        <KpiCard label="Outstanding" value={inr(k.totalDue - k.confirmedCollected)} icon={Clock} accent="amber" hint={`${k.partialCount} partial`} />
        <KpiCard label="Unmatched" value={inr(k.unmatchedAmount)} icon={FileWarning} accent="red" hint={`${k.unresolvedExceptions} exceptions`} />
      </div>

      {/* Reconciliation progress + status breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Progress */}
        <div className="lg:col-span-2 rounded-lg border bg-card p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-medium">Reconciliation Progress</h2>
              <p className="text-[11px] text-muted-foreground mt-0.5">Share of payments matched to a student</p>
            </div>
            <p className="text-2xl font-semibold tabular-nums">{k.reconciliationPct}%</p>
          </div>
          <div className="h-2 rounded-full bg-muted overflow-hidden">
            <div className="h-full rounded-full bg-foreground transition-all duration-500" style={{ width: `${k.reconciliationPct}%` }} />
          </div>
          <div className="mt-4 grid grid-cols-4 gap-3 text-center">
            <div className="border-l pl-3 first:border-l-0 first:pl-0">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Students</p>
              <p className="text-base font-semibold mt-0.5 tabular-nums">{k.studentCount}</p>
            </div>
            <div className="border-l pl-3">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Screenshots</p>
              <p className="text-base font-semibold mt-0.5 tabular-nums">{k.screenshotCount}</p>
            </div>
            <div className="border-l pl-3">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Awaiting</p>
              <p className="text-base font-semibold mt-0.5 tabular-nums">{k.awaitingReview}</p>
            </div>
            <div className="border-l pl-3">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Exceptions</p>
              <p className="text-base font-semibold mt-0.5 tabular-nums text-red-600">{k.unresolvedExceptions}</p>
            </div>
          </div>
        </div>

        {/* Status breakdown */}
        <div className="rounded-lg border bg-card p-4">
          <h2 className="text-sm font-medium mb-3">Payment Status</h2>
          <div className="space-y-2">
            {c.matchedVsUnresolved.map((m, i) => {
              const total = c.matchedVsUnresolved.reduce((s, x) => s + x.value, 0)
              const pct = total > 0 ? Math.round((m.value / total) * 100) : 0
              const color = i === 0 ? 'bg-emerald-500' : i === 1 ? 'bg-amber-500' : 'bg-red-500'
              return (
                <div key={m.name} className="flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${color} shrink-0`} />
                  <span className="text-xs text-muted-foreground flex-1">{m.name}</span>
                  <span className="text-xs font-medium tabular-nums">{m.value}</span>
                  <span className="text-[10px] text-muted-foreground tabular-nums w-8 text-right">{pct}%</span>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-lg border bg-card p-4">
          <h2 className="text-sm font-medium mb-1">Collection Trend</h2>
          <p className="text-[11px] text-muted-foreground mb-3">Last 6 months — verified vs unmatched</p>
          <ResponsiveContainer width="100%" height={200}>
            <AreaChart data={c.collectionOverTime}>
              <defs>
                <linearGradient id="gCol" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#059669" stopOpacity={0.2} />
                  <stop offset="95%" stopColor="#059669" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="gUnm" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.15} />
                  <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" className="stroke-muted" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: 'oklch(0.52 0 0)' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 10, fill: 'oklch(0.52 0 0)' }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} axisLine={false} tickLine={false} width={40} />
              <Tooltip formatter={(v: number) => inr(v)} contentStyle={{ fontSize: 11, borderRadius: 6, border: '1px solid oklch(0.91 0 0)' }} />
              <Area type="monotone" dataKey="collected" stroke="#059669" strokeWidth={1.5} fill="url(#gCol)" name="Verified" />
              <Area type="monotone" dataKey="unmatched" stroke="#f59e0b" strokeWidth={1.5} fill="url(#gUnm)" name="Unmatched" />
            </AreaChart>
          </ResponsiveContainer>
          <div className="flex gap-4 mt-2 text-[11px]">
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Verified</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-500" /> Unmatched</span>
          </div>
        </div>

        <div className="rounded-lg border bg-card p-4">
          <h2 className="text-sm font-medium mb-1">Batch-wise Collection</h2>
          <p className="text-[11px] text-muted-foreground mb-3">Collected vs remaining per batch</p>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={c.batchWise} layout="vertical" margin={{ left: 10, right: 10 }}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-muted" horizontal={false} />
              <XAxis type="number" tick={{ fontSize: 10, fill: 'oklch(0.52 0 0)' }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="name" tick={{ fontSize: 10, fill: 'oklch(0.52 0 0)' }} width={100} axisLine={false} tickLine={false} />
              <Tooltip formatter={(v: number) => inr(v)} contentStyle={{ fontSize: 11, borderRadius: 6, border: '1px solid oklch(0.91 0 0)' }} />
              <Bar dataKey="collected" stackId="a" fill="#059669" name="Collected" radius={[0, 0, 0, 0]} />
              <Bar dataKey="remaining" stackId="a" fill="#e2e8f0" name="Remaining" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
          <div className="flex gap-4 mt-2 text-[11px]">
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Collected</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-slate-300" /> Remaining</span>
          </div>
        </div>
      </div>

      {/* Recent activity — flat panels, not cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Recent imports */}
        <div className="rounded-lg border bg-card">
          <div className="flex items-center justify-between px-4 py-3 border-b">
            <h2 className="text-sm font-medium">Recent Imports</h2>
            <button onClick={() => onNavigate('imports')} className="text-[11px] text-muted-foreground hover:text-foreground transition-colors flex items-center gap-0.5">
              View all <ArrowRight className="h-3 w-3" />
            </button>
          </div>
          <div className="divide-y">
            {data.recentImports.length === 0 ? (
              <EmptyState icon={UploadIcon} title="No imports yet" description="Upload a student CSV or bank statement to get started." />
            ) : (
              data.recentImports.slice(0, 5).map(imp => (
                <div key={imp.id} className="flex items-center justify-between gap-2 px-4 py-2.5 hover:bg-muted/30 transition-colors">
                  <div className="min-w-0 flex items-center gap-2.5">
                    <UploadIcon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-medium truncate">{imp.fileName || imp.type}</p>
                      <p className="text-[10px] text-muted-foreground">{fmtDate(imp.createdAt)} · {imp.committedRows}/{imp.totalRows} rows</p>
                    </div>
                  </div>
                  <StatusBadge status={imp.status} size="sm" />
                </div>
              ))
            )}
          </div>
        </div>

        {/* Recent activity */}
        <div className="rounded-lg border bg-card">
          <div className="flex items-center justify-between px-4 py-3 border-b">
            <h2 className="text-sm font-medium">Recent Activity</h2>
            <button onClick={() => onNavigate('audit')} className="text-[11px] text-muted-foreground hover:text-foreground transition-colors flex items-center gap-0.5">
              View all <ArrowRight className="h-3 w-3" />
            </button>
          </div>
          <div className="divide-y">
            {data.recentCorrections.length === 0 ? (
              <EmptyState icon={ScrollText} title="No activity yet" description="Match a payment to see it logged here." />
            ) : (
              data.recentCorrections.slice(0, 5).map(a => (
                <div key={a.id} className="flex items-center justify-between gap-2 px-4 py-2.5 hover:bg-muted/30 transition-colors">
                  <div className="min-w-0 flex items-center gap-2.5">
                    <div className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-medium truncate">{a.action.split('.').pop()?.replace(/_/g, ' ') || a.action}</p>
                      <p className="text-[10px] text-muted-foreground">{a.actorName} · {timeAgo(a.createdAt)}</p>
                    </div>
                  </div>
                  <code className="text-[10px] text-muted-foreground font-mono truncate max-w-[80px]">{a.entityId?.slice(-8) || '—'}</code>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
