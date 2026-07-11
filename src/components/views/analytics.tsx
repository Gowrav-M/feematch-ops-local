'use client'
import { useEffect, useState } from 'react'
import { api, inr } from '@/lib/api'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { EmptyState, LoadingState, ErrorState } from '@/components/shared/states'
import { KpiCard } from '@/components/shared/kpi-card'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  BarChart, Bar, LineChart, Line, PieChart, Pie, Cell, Legend, RadialBarChart, RadialBar,
} from 'recharts'
import { TrendingUp, Clock, AlertCircle, Wallet, Activity, Zap, Trophy, X, Users, Download } from 'lucide-react'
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

export function AnalyticsView() {
  const [data, setData] = useState<AnalyticsData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedBatch, setSelectedBatch] = useState<typeof data.batchPerf[0] | null>(null)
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

  if (loading) return <LoadingState rows={8} />
  if (error) return <ErrorState message={error} onRetry={load} />
  if (!data) return null

  const agingData = Object.entries(data.aging).map(([name, value], i) => ({ name, value, fill: AGING_COLORS[i] }))
  const collectionPct = data.summary.totalOutstanding + data.summary.totalCollected > 0
    ? Math.round((data.summary.totalCollected / (data.summary.totalOutstanding + data.summary.totalCollected)) * 100)
    : 0

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
            <Activity className="h-5 w-5" /> Analytics
          </h1>
          <p className="text-sm text-muted-foreground">Collection trends, batch performance, and reconciliation velocity.</p>
        </div>
        {/* Date range selector + export */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border bg-muted/30 p-0.5">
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
                  'px-3 py-1 text-xs font-medium rounded-md transition-colors',
                  range === r.key ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {r.label}
              </button>
            ))}
          </div>
          <Button variant="outline" size="sm" onClick={exportCSV} className="gap-1.5 h-8">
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
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2"><TrendingUp className="h-4 w-4 text-emerald-600" /> Collection Trend — Last 8 Weeks</CardTitle>
          <CardDescription className="text-xs">Confirmed vs unmatched amounts over time.</CardDescription>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={260}>
            <AreaChart data={data.weeks}>
              <defs>
                <linearGradient id="gCollected" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#059669" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#059669" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="gUnmatched" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} className="text-muted-foreground" />
              <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} className="text-muted-foreground" />
              <Tooltip formatter={(v: number) => inr(v)} contentStyle={{ fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Area type="monotone" dataKey="collected" stroke="#059669" strokeWidth={2} fill="url(#gCollected)" name="Confirmed" />
              <Area type="monotone" dataKey="unmatched" stroke="#f59e0b" strokeWidth={2} fill="url(#gUnmatched)" name="Unmatched" />
            </AreaChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* Batch performance + Daily rate */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2"><Trophy className="h-4 w-4 text-amber-600" /> Batch Performance</CardTitle>
            <CardDescription className="text-xs">Collection rate by batch.</CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={data.batchPerf} layout="vertical" margin={{ left: 20, right: 20 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" horizontal={false} />
                <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} tickFormatter={(v) => `${v}%`} className="text-muted-foreground" />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={110} className="text-muted-foreground" />
                <Tooltip formatter={(v: number) => `${v}%`} contentStyle={{ fontSize: 12 }} />
                <Bar dataKey="collectionRate" radius={[0, 4, 4, 0]} name="Collection Rate">
                  {data.batchPerf.map((entry, i) => (
                    <Cell key={i} fill={entry.collectionRate >= 80 ? '#059669' : entry.collectionRate >= 60 ? '#d97706' : '#dc2626'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <div className="mt-3 space-y-1.5">
              {data.batchPerf.map(b => (
                <button
                  key={b.code}
                  onClick={() => setSelectedBatch(b)}
                  className="w-full flex items-center justify-between text-xs rounded border p-2 hover:bg-muted/40 hover:border-muted-foreground/30 transition-colors text-left"
                >
                  <div className="min-w-0">
                    <span className="font-medium">{b.name}</span>
                    <span className="text-muted-foreground ml-2">{b.students} students · {b.overdue} overdue</span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-muted-foreground">{inr(b.collected)} / {inr(b.totalDue)}</span>
                    <Badge variant="outline" className={b.collectionRate >= 80 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : b.collectionRate >= 60 ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-red-50 text-red-700 border-red-200'}>
                      {b.collectionRate}%
                    </Badge>
                  </div>
                </button>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2"><Zap className="h-4 w-4 text-blue-600" /> Daily Reconciliation Rate</CardTitle>
            <CardDescription className="text-xs">Share of payments matched per day (14 days).</CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={data.dailyRate}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} className="text-muted-foreground" />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} tickFormatter={(v) => `${v}%`} className="text-muted-foreground" />
                <Tooltip formatter={(v: number) => `${v}%`} contentStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="rate" stroke="#2563eb" strokeWidth={2} dot={{ r: 3, fill: '#2563eb' }} name="Match Rate" />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Source breakdown + Exception aging */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Payment Source Breakdown</CardTitle>
            <CardDescription className="text-xs">Volume and match rate by source.</CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie data={data.sourceBreakdown} dataKey="amount" nameKey="source" cx="50%" cy="50%" outerRadius={70} label={(e: any) => `${(e.percent * 100).toFixed(0)}%`} labelLine={false}>
                  {data.sourceBreakdown.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                </Pie>
                <Tooltip formatter={(v: number) => inr(v)} contentStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
            <div className="mt-3 space-y-1.5">
              {data.sourceBreakdown.map((s, i) => (
                <div key={s.source} className="flex items-center justify-between text-xs rounded border p-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
                    <span className="font-medium truncate">{s.source}</span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-muted-foreground">{s.count} pmt</span>
                    <span className="font-medium">{inr(s.amount)}</span>
                    <Badge variant="outline" className="text-[10px]">{s.matchRate}% match</Badge>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Exception Aging</CardTitle>
            <CardDescription className="text-xs">Open exceptions by age bucket.</CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={220}>
              <RadialBarChart innerRadius="30%" outerRadius="100%" data={agingData} startAngle={90} endAngle={-270}>
                <RadialBar dataKey="value" cornerRadius={6} background />
                <Legend iconType="circle" layout="vertical" verticalAlign="middle" align="right" wrapperStyle={{ fontSize: 12 }} />
                <Tooltip contentStyle={{ fontSize: 12 }} />
              </RadialBarChart>
            </ResponsiveContainer>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {agingData.map((a, i) => (
                <div key={a.name} className="flex items-center justify-between rounded border p-2 text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full" style={{ background: AGING_COLORS[i] }} />
                    <span>{a.name}</span>
                  </div>
                  <span className="font-semibold tabular-nums">{a.value}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Batch detail dialog */}
      <Dialog open={!!selectedBatch} onOpenChange={(o) => !o && setSelectedBatch(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Trophy className="h-4 w-4 text-amber-600" /> {selectedBatch?.name}
            </DialogTitle>
          </DialogHeader>
          {selectedBatch && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border p-3">
                  <p className="text-[10px] text-muted-foreground uppercase">Collection Rate</p>
                  <p className={`text-2xl font-bold ${selectedBatch.collectionRate >= 80 ? 'text-emerald-600' : selectedBatch.collectionRate >= 60 ? 'text-amber-600' : 'text-red-600'}`}>{selectedBatch.collectionRate}%</p>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="text-[10px] text-muted-foreground uppercase">Students</p>
                  <p className="text-2xl font-bold flex items-center gap-1"><Users className="h-4 w-4" />{selectedBatch.students}</p>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="text-[10px] text-muted-foreground uppercase">Collected</p>
                  <p className="text-lg font-bold text-emerald-600">{inr(selectedBatch.collected)}</p>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="text-[10px] text-muted-foreground uppercase">Outstanding</p>
                  <p className="text-lg font-bold text-amber-600">{inr(selectedBatch.outstanding)}</p>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="text-[10px] text-muted-foreground uppercase">Total Due</p>
                  <p className="text-lg font-bold">{inr(selectedBatch.totalDue)}</p>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="text-[10px] text-muted-foreground uppercase">Overdue Fees</p>
                  <p className="text-lg font-bold text-red-600">{selectedBatch.overdue}</p>
                </div>
              </div>
              {/* Collection progress bar */}
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-muted-foreground">Collection progress</span>
                  <span className="font-medium">{selectedBatch.collectionRate}%</span>
                </div>
                <div className="h-2.5 rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${selectedBatch.collectionRate}%`,
                      background: selectedBatch.collectionRate >= 80 ? '#059669' : selectedBatch.collectionRate >= 60 ? '#d97706' : '#dc2626'
                    }}
                  />
                </div>
              </div>
              <div className="rounded-lg bg-muted/30 p-3 text-xs text-muted-foreground">
                <p><b className="text-foreground">Batch code:</b> {selectedBatch.code}</p>
                <p className="mt-1">Click a batch in the Analytics view to see this breakdown. Navigate to Fee Ledger to manage individual fee instances.</p>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
