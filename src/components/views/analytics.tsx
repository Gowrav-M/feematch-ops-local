'use client'
import { useEffect, useState } from 'react'
import { api, inr } from '@/lib/api'
import { EmptyState, LoadingState, ErrorState, CardSkeleton } from '@/components/shared/states'
import { KpiCard } from '@/components/shared/kpi-card'
import { StatusBadge } from '@/components/shared/status-badge'
import { Button } from '@/components/ui/button'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  BarChart, Bar, LineChart, Line, PieChart, Pie, Cell, Legend,
} from 'recharts'
import { TrendingUp, Clock, AlertCircle, Wallet, Zap, Trophy, Users, Download } from 'lucide-react'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'

interface AnalyticsData {
  weeks: { label: string; collected: number; unmatched: number; count: number }[]
  batchPerf: { name: string; code: string; totalDue: number; collected: number; outstanding: number; collectionRate: number; students: number; overdue: number }[]
  sourceBreakdown: { source: string; count: number; amount: number; matched: number; matchRate: number }[]
  velocity: { avgMatchTime: number; medianMatchTime: number; totalMatched: number }
  aging: { '0-24h': number; '1-3d': number; '3-7d': number; '7d+': number }
  dailyRate: { date: string; rate: number; collected: number; total: number }[]
  summary: { totalPayments: number; totalCollected: number; totalOutstanding: number; openExceptions: number }
}

const PIE_COLORS = ['#059669', '#d97706', '#dc2626', '#2563eb', '#7c3aed', '#db2777']
const AGING_COLORS = ['#059669', '#d97706', '#ea580c', '#dc2626']

/** Map a collection rate (0-100) to a StatusBadge semantic status. */
function rateStatus(rate: number): string {
  if (rate >= 80) return 'matched'
  if (rate >= 60) return 'partial'
  return 'failed'
}

const AXIS_TICK = { fontSize: 10, fill: 'oklch(0.52 0 0)' }
const TOOLTIP_STYLE = { fontSize: 11, borderRadius: 6, border: '1px solid oklch(0.91 0 0)' }

export function AnalyticsView() {
  const [data, setData] = useState<AnalyticsData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedBatch, setSelectedBatch] = useState<AnalyticsData['batchPerf'][number] | null>(null)
  const [range, setRange] = useState<'7d' | '30d' | '90d' | 'all'>('30d')

  const load = () => {
    setLoading(true); setError(null)
    api<AnalyticsData>(`/api/analytics?range=${range}`)
      .then(setData)
      .catch(e => setError(e.message))
      .finally(() => setLoading(false))
  }
  useEffect(load, [range])

  const exportCSV = async () => {
    try {
      const res = await fetch(`/api/analytics?range=${range}&format=csv`, { credentials: 'same-origin' })
      if (!res.ok) throw new Error('Export failed')
      const text = await res.text()
      const blob = new Blob([text], { type: 'text/csv' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `analytics-${range}-${new Date().toISOString().slice(0, 10)}.csv`
      a.click()
      URL.revokeObjectURL(url)
      toast.success('Analytics exported as CSV')
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  if (loading) return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <div className="h-6 w-28 rounded bg-muted/60 animate-pulse mb-1.5" />
          <div className="h-3.5 w-64 rounded bg-muted/40 animate-pulse" />
        </div>
        <div className="h-8 w-32 rounded bg-muted/40 animate-pulse" />
      </div>
      <CardSkeleton count={4} />
      <div className="rounded-lg border bg-card p-4 space-y-3">
        <div className="h-4 w-40 rounded bg-muted/60 animate-pulse" />
        <div className="h-40 w-full rounded bg-muted/30 animate-pulse" />
      </div>
    </div>
  )
  if (error) return <ErrorState message={error} onRetry={load} />
  if (!data) return null

  const agingData = Object.entries(data.aging).map(([name, value], i) => ({ name, value, fill: AGING_COLORS[i] }))
  const collectionPct = data.summary.totalOutstanding + data.summary.totalCollected > 0
    ? Math.round((data.summary.totalCollected / (data.summary.totalOutstanding + data.summary.totalCollected)) * 100)
    : 0

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Analytics</h1>
          <p className="text-xs text-muted-foreground mt-0.5">Collection trends, batch performance, and reconciliation velocity.</p>
        </div>
        {/* Date range selector + export */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-0.5 rounded-md border bg-muted/40 p-0.5 h-7">
            {([
              { key: '7d', label: '7D' },
              { key: '30d', label: '30D' },
              { key: '90d', label: '90D' },
              { key: 'all', label: 'All' },
            ] as const).map(r => (
              <button
                key={r.key}
                onClick={() => setRange(r.key)}
                className={cn(
                  'px-2.5 h-6 text-xs font-medium rounded transition-colors',
                  range === r.key ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {r.label}
              </button>
            ))}
          </div>
          <Button variant="outline" size="sm" onClick={exportCSV} className="gap-1.5 h-8 text-xs">
            <Download className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Export</span>
          </Button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KpiCard label="Total Collected" value={inr(data.summary.totalCollected)} icon={Wallet} accent="emerald" />
        <KpiCard label="Outstanding" value={inr(data.summary.totalOutstanding)} icon={AlertCircle} accent="amber" hint={`${collectionPct}% collected`} />
        <KpiCard label="Avg Match Time" value={`${data.velocity.avgMatchTime}h`} icon={Clock} accent="blue" hint={`median ${data.velocity.medianMatchTime}h`} />
        <KpiCard label="Open Exceptions" value={data.summary.openExceptions} icon={AlertCircle} accent="red" hint="needs attention" />
      </div>

      {/* Collection trend (8 weeks) */}
      <div className="rounded-lg border bg-card p-4">
        <div className="flex items-start justify-between mb-3">
          <div>
            <h2 className="text-sm font-medium flex items-center gap-2"><TrendingUp className="h-4 w-4 text-emerald-600" /> Collection Trend — Last 8 Weeks</h2>
            <p className="text-[11px] text-muted-foreground mt-0.5">Confirmed vs unmatched amounts over time.</p>
          </div>
        </div>
        <ResponsiveContainer width="100%" height={240}>
          <AreaChart data={data.weeks} margin={{ left: 0, right: 0, top: 5, bottom: 0 }}>
            <defs>
              <linearGradient id="gCollected" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#059669" stopOpacity={0.2} />
                <stop offset="95%" stopColor="#059669" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="gUnmatched" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.15} />
                <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" className="stroke-muted" vertical={false} />
            <XAxis dataKey="label" tick={AXIS_TICK} axisLine={false} tickLine={false} />
            <YAxis tick={AXIS_TICK} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} axisLine={false} tickLine={false} width={40} />
            <Tooltip formatter={(v: number) => inr(v)} contentStyle={TOOLTIP_STYLE} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <Area type="monotone" dataKey="collected" stroke="#059669" strokeWidth={1.5} fill="url(#gCollected)" name="Confirmed" />
            <Area type="monotone" dataKey="unmatched" stroke="#f59e0b" strokeWidth={1.5} fill="url(#gUnmatched)" name="Unmatched" />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      {/* Batch performance + Daily rate */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-lg border bg-card p-4">
          <h2 className="text-sm font-medium flex items-center gap-2 mb-0.5"><Trophy className="h-4 w-4 text-amber-600" /> Batch Performance</h2>
          <p className="text-[11px] text-muted-foreground mb-3">Collection rate by batch — click a row for detail.</p>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={data.batchPerf} layout="vertical" margin={{ left: 10, right: 10 }}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-muted" horizontal={false} />
              <XAxis type="number" domain={[0, 100]} tick={AXIS_TICK} tickFormatter={(v) => `${v}%`} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="name" tick={AXIS_TICK} width={100} axisLine={false} tickLine={false} />
              <Tooltip formatter={(v: number) => `${v}%`} contentStyle={TOOLTIP_STYLE} />
              <Bar dataKey="collectionRate" radius={[0, 4, 4, 0]} name="Collection Rate">
                {data.batchPerf.map((entry, i) => (
                  <Cell key={i} fill={entry.collectionRate >= 80 ? '#059669' : entry.collectionRate >= 60 ? '#d97706' : '#dc2626'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <div className="mt-3 space-y-1">
            {data.batchPerf.map(b => (
              <button
                key={b.code}
                onClick={() => setSelectedBatch(b)}
                className="w-full flex items-center justify-between text-xs rounded-md border px-3 py-2 hover:bg-muted/40 hover:border-muted-foreground/30 transition-colors text-left"
              >
                <div className="min-w-0">
                  <span className="font-medium">{b.name}</span>
                  <span className="text-muted-foreground ml-2 tabular-nums">{b.students} students · {b.overdue} overdue</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-muted-foreground tabular-nums">{inr(b.collected)} / {inr(b.totalDue)}</span>
                  <StatusBadge
                    status={rateStatus(b.collectionRate)}
                    label={`${b.collectionRate}%`}
                    size="sm"
                  />
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-lg border bg-card p-4">
          <h2 className="text-sm font-medium flex items-center gap-2 mb-0.5"><Zap className="h-4 w-4 text-blue-600" /> Daily Reconciliation Rate</h2>
          <p className="text-[11px] text-muted-foreground mb-3">Share of payments matched per day (14 days).</p>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={data.dailyRate} margin={{ left: 0, right: 0, top: 5, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-muted" vertical={false} />
              <XAxis dataKey="date" tick={AXIS_TICK} axisLine={false} tickLine={false} />
              <YAxis domain={[0, 100]} tick={AXIS_TICK} tickFormatter={(v) => `${v}%`} axisLine={false} tickLine={false} width={36} />
              <Tooltip formatter={(v: number) => `${v}%`} contentStyle={TOOLTIP_STYLE} />
              <Line type="monotone" dataKey="rate" stroke="#2563eb" strokeWidth={1.5} dot={{ r: 2.5, fill: '#2563eb' }} name="Match Rate" />
            </LineChart>
          </ResponsiveContainer>
          <div className="mt-3 flex items-center justify-between text-[11px] text-muted-foreground px-1">
            <span>Avg over period</span>
            <span className="font-medium text-foreground tabular-nums">
              {data.dailyRate.length > 0
                ? `${Math.round(data.dailyRate.reduce((s, d) => s + d.rate, 0) / data.dailyRate.length)}%`
                : '—'}
            </span>
          </div>
        </div>
      </div>

      {/* Source breakdown + Exception aging */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-lg border bg-card p-4">
          <h2 className="text-sm font-medium mb-0.5">Payment Source Breakdown</h2>
          <p className="text-[11px] text-muted-foreground mb-3">Volume and match rate by source.</p>
          <ResponsiveContainer width="100%" height={180}>
            <PieChart>
              <Pie data={data.sourceBreakdown} role="img" aria-label="Payment source breakdown" dataKey="amount" nameKey="source" cx="50%" cy="50%" outerRadius={60} label={(e: { percent?: number }) => `${((e.percent ?? 0) * 100).toFixed(0)}%`} labelLine={false} style={{ fontSize: 10 }}>
                {data.sourceBreakdown.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
              </Pie>
              <Tooltip formatter={(v: number) => inr(v)} contentStyle={TOOLTIP_STYLE} />
            </PieChart>
          </ResponsiveContainer>
          <div className="mt-3 space-y-1">
            {data.sourceBreakdown.map((s, i) => (
              <div key={s.source} className="flex items-center justify-between text-xs rounded-md border px-3 py-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="h-2 w-2 rounded-full shrink-0" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
                  <span className="font-medium truncate">{s.source}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-muted-foreground tabular-nums">{s.count} pmt</span>
                  <span className="font-medium tabular-nums">{inr(s.amount)}</span>
                  <StatusBadge
                    status={rateStatus(s.matchRate)}
                    label={`${s.matchRate}%`}
                    size="sm"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-lg border bg-card p-4">
          <h2 className="text-sm font-medium mb-0.5">Exception Aging</h2>
          <p className="text-[11px] text-muted-foreground mb-3">Open exceptions by age bucket.</p>
          {/* Accessible horizontal bar chart. The chart container carries an
              accessible label and the SVG paths are marked aria-hidden so the
              underlying data table below is the canonical text source. */}
          <div role="figure" aria-label="Exception aging chart" className="mb-3">
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={agingData} layout="vertical" margin={{ left: 10, right: 20, top: 5, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" horizontal={false} />
                <XAxis type="number" tick={AXIS_TICK} allowDecimals={false} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" tick={AXIS_TICK} width={48} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="value" radius={[0, 4, 4, 0]} name="Open exceptions">
                  {agingData.map((entry, i) => (
                    <Cell key={i} fill={AGING_COLORS[i % AGING_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          {/* Canonical text/data table — screen-reader accessible */}
          <table className="w-full text-xs" aria-label="Exception aging counts">
            <caption className="sr-only">Open exceptions grouped by age bucket</caption>
            <thead>
              <tr className="text-[10px] uppercase tracking-wider text-muted-foreground">
                <th scope="col" className="text-left font-medium py-1.5">Age bucket</th>
                <th scope="col" className="text-right font-medium py-1.5">Open exceptions</th>
              </tr>
            </thead>
            <tbody>
              {agingData.map((a, i) => (
                <tr key={a.name} className="border-t">
                  <td className="py-1.5">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full" style={{ background: AGING_COLORS[i] }} aria-hidden="true" />
                      {a.name}
                    </span>
                  </td>
                  <td className="py-1.5 text-right font-semibold tabular-nums">{a.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Batch detail dialog */}
      <Dialog open={!!selectedBatch} onOpenChange={(o) => !o && setSelectedBatch(null)}>
        <DialogContent className="max-w-md" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Trophy className="h-4 w-4 text-amber-600" /> {selectedBatch?.name}
            </DialogTitle>
          </DialogHeader>
          {selectedBatch && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-md border p-3">
                  <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Collection Rate</p>
                  <p className={cn(
                    'text-xl font-semibold mt-0.5 tabular-nums',
                    selectedBatch.collectionRate >= 80 ? 'text-emerald-600'
                      : selectedBatch.collectionRate >= 60 ? 'text-amber-600'
                        : 'text-red-600'
                  )}>{selectedBatch.collectionRate}%</p>
                </div>
                <div className="rounded-md border p-3">
                  <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Students</p>
                  <p className="text-xl font-semibold mt-0.5 flex items-center gap-1 tabular-nums"><Users className="h-4 w-4 text-muted-foreground" />{selectedBatch.students}</p>
                </div>
                <div className="rounded-md border p-3">
                  <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Collected</p>
                  <p className="text-base font-semibold mt-0.5 text-emerald-600 tabular-nums">{inr(selectedBatch.collected)}</p>
                </div>
                <div className="rounded-md border p-3">
                  <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Outstanding</p>
                  <p className="text-base font-semibold mt-0.5 text-amber-600 tabular-nums">{inr(selectedBatch.outstanding)}</p>
                </div>
                <div className="rounded-md border p-3">
                  <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Total Due</p>
                  <p className="text-base font-semibold mt-0.5 tabular-nums">{inr(selectedBatch.totalDue)}</p>
                </div>
                <div className="rounded-md border p-3">
                  <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Overdue Fees</p>
                  <p className="text-base font-semibold mt-0.5 text-red-600 tabular-nums">{selectedBatch.overdue}</p>
                </div>
              </div>
              {/* Collection progress bar */}
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-muted-foreground">Collection progress</span>
                  <span className="font-medium tabular-nums">{selectedBatch.collectionRate}%</span>
                </div>
                <div className="h-2 rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${selectedBatch.collectionRate}%`,
                      background: selectedBatch.collectionRate >= 80 ? '#059669' : selectedBatch.collectionRate >= 60 ? '#d97706' : '#dc2626'
                    }}
                  />
                </div>
              </div>
              <div className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
                <p><b className="text-foreground font-medium">Batch code:</b> <code className="font-mono">{selectedBatch.code}</code></p>
                <p className="mt-1">Click a batch in the Analytics view to see this breakdown. Navigate to Fee Ledger to manage individual fee instances.</p>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
