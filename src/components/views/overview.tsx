'use client'
import { useEffect, useState } from 'react'
import { api, inr, fmtDate, type ViewKey } from '@/lib/api'
import { KpiCard } from '@/components/shared/kpi-card'
import { StatusBadge } from '@/components/shared/status-badge'
import { EmptyState, LoadingState, ErrorState, CardSkeleton, TableSkeleton } from '@/components/shared/states'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Wallet, CheckCircle2, AlertCircle, Clock, FileWarning, Gauge, Users, Image as ImageIcon,
  ArrowRight, GitCompareArrows, Upload as UploadIcon, ScrollText, MessageSquare, FileBarChart, Upload,
} from 'lucide-react'
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  PieChart, Pie, Cell, BarChart, Bar, Legend,
} from 'recharts'
import { cn } from '@/lib/utils'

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

const PIE_COLORS = ['#059669', '#f59e0b', '#dc2626']

export function OverviewView({ onNavigate, onOpenOnboarding }: { onNavigate: (v: ViewKey) => void; onOpenOnboarding?: () => void }) {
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
        <div className="h-7 w-40 rounded-md bg-muted/60 animate-pulse mb-2" />
        <div className="h-4 w-72 rounded-md bg-muted/40 animate-pulse" />
      </div>
      <CardSkeleton count={5} />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-lg border p-4 space-y-3">
          <div className="h-5 w-48 rounded bg-muted/60 animate-pulse" />
          <div className="h-2 w-full rounded bg-muted/40 animate-pulse" />
          <div className="grid grid-cols-3 gap-3 mt-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="rounded border p-3 space-y-2">
                <div className="h-3 w-16 rounded bg-muted/60 animate-pulse" />
                <div className="h-5 w-20 rounded bg-muted/40 animate-pulse" />
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-lg border p-4 space-y-3">
          <div className="h-5 w-32 rounded bg-muted/60 animate-pulse" />
          <div className="h-32 w-full rounded bg-muted/40 animate-pulse" />
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="rounded-lg border p-4 space-y-3">
            <div className="h-5 w-40 rounded bg-muted/60 animate-pulse" />
            <div className="h-48 w-full rounded bg-muted/40 animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  )
  if (error) return <ErrorState message={error} onRetry={load} />
  if (!data) return null

  const { kpis: k, charts: c } = data
  const collectionPct = k.totalDue > 0 ? Math.round((k.confirmedCollected / k.totalDue) * 100) : 0

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Overview</h1>
          <p className="text-sm text-muted-foreground">Current fee cycle reconciliation status.</p>
        </div>
        <Button onClick={() => onNavigate('reconciliation')} className="gap-2">
          <GitCompareArrows className="h-4 w-4" /> Open Reconciliation
        </Button>
      </div>

      {/* KPI grid — clickable drill-down */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        <button onClick={() => onNavigate('fee-ledger')} className="text-left transition-transform hover:-translate-y-0.5">
          <KpiCard label="Total Due" value={inr(k.totalDue)} icon={Wallet} accent="default" hint="View ledger →" />
        </button>
        <button onClick={() => onNavigate('payments')} className="text-left transition-transform hover:-translate-y-0.5">
          <KpiCard label="Confirmed Collected" value={inr(k.confirmedCollected)} icon={CheckCircle2} accent="emerald" delta={`${collectionPct}% of due`} deltaPositive hint="View payments →" />
        </button>
        <button onClick={() => onNavigate('fee-ledger')} className="text-left transition-transform hover:-translate-y-0.5">
          <KpiCard label="Overdue" value={inr(k.overdueAmount)} icon={Clock} accent="red" hint={`${k.partialCount} partial payments`} />
        </button>
        <button onClick={() => onNavigate('reconciliation')} className="text-left transition-transform hover:-translate-y-0.5">
          <KpiCard label="Unmatched Amount" value={inr(k.unmatchedAmount)} icon={FileWarning} accent="amber" hint={`${k.awaitingReview} awaiting review`} />
        </button>
        <button onClick={() => onNavigate('reconciliation')} className="text-left transition-transform hover:-translate-y-0.5">
          <KpiCard label="Exceptions" value={k.unresolvedExceptions} icon={AlertCircle} accent="amber" hint="unresolved →" />
        </button>
      </div>

      {/* Quick action cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <QuickActionCard icon={GitCompareArrows} label="Reconcile" description="Match pending payments" onClick={() => onNavigate('reconciliation')} accent="emerald" />
        <QuickActionCard icon={Upload} label="Import" description="Upload CSV or bank statement" onClick={() => onNavigate('imports')} accent="blue" />
        <QuickActionCard icon={MessageSquare} label="Send Reminders" description="WhatsApp due reminders" onClick={() => onNavigate('messages')} accent="amber" />
        <QuickActionCard icon={FileBarChart} label="Reports" description="Export collection data" onClick={() => onNavigate('reports')} accent="default" />
      </div>

      {/* Reconciliation progress + secondary KPIs */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base">Reconciliation Completion</CardTitle>
                <CardDescription className="text-xs">Share of payments matched to a student.</CardDescription>
              </div>
              <div className="text-right">
                <p className="text-2xl font-semibold tabular-nums">{k.reconciliationPct}%</p>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <Progress value={k.reconciliationPct} className="h-2.5" />
            <div className="mt-4 grid grid-cols-3 gap-3 text-center">
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Students</p>
                <p className="text-lg font-semibold mt-0.5 flex items-center justify-center gap-1"><Users className="h-3.5 w-3.5" />{k.studentCount}</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Screenshots</p>
                <p className="text-lg font-semibold mt-0.5 flex items-center justify-center gap-1"><ImageIcon className="h-3.5 w-3.5" />{k.screenshotCount}</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Avg. health</p>
                <p className="text-lg font-semibold mt-0.5 flex items-center justify-center gap-1"><Gauge className="h-3.5 w-3.5" />{k.reconciliationPct >= 85 ? 'Good' : k.reconciliationPct >= 60 ? 'Fair' : 'Needs work'}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Matched vs Unresolved</CardTitle>
            <CardDescription className="text-xs">Payment status breakdown.</CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={160}>
              <PieChart>
                <Pie data={c.matchedVsUnresolved} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={38} outerRadius={60} paddingAngle={2}>
                  {c.matchedVsUnresolved.map((_, i) => <Cell key={i} fill={PIE_COLORS[i]} />)}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
            <div className="flex justify-center gap-3 text-xs mt-1">
              {c.matchedVsUnresolved.map((m, i) => (
                <span key={m.name} className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full" style={{ background: PIE_COLORS[i] }} />
                  {m.name}: <b>{m.value}</b>
                </span>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Collection Over Time</CardTitle>
            <CardDescription className="text-xs">Last 6 months — confirmed vs unmatched.</CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={c.collectionOverTime}>
                <defs>
                  <linearGradient id="gCol" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gUnm" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} className="text-muted-foreground" />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} className="text-muted-foreground" />
                <Tooltip formatter={(v: number) => inr(v)} contentStyle={{ fontSize: 12 }} />
                <Area type="monotone" dataKey="collected" stroke="#059669" strokeWidth={2} fill="url(#gCol)" name="Confirmed" />
                <Area type="monotone" dataKey="unmatched" stroke="#f59e0b" strokeWidth={2} fill="url(#gUnm)" name="Unmatched" />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Batch-wise Collection</CardTitle>
            <CardDescription className="text-xs">Collected vs remaining dues per batch.</CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={c.batchWise} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11 }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} className="text-muted-foreground" />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={120} className="text-muted-foreground" />
                <Tooltip formatter={(v: number) => inr(v)} contentStyle={{ fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="collected" stackId="a" fill="#059669" name="Collected" />
                <Bar dataKey="remaining" stackId="a" fill="#e5e7eb" name="Remaining" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Recent lists */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-3 flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle className="text-base">Recent Imports</CardTitle>
              <CardDescription className="text-xs">Latest import activity.</CardDescription>
            </div>
            <Button variant="ghost" size="sm" className="gap-1 text-xs" onClick={() => onNavigate('imports')}>
              View all <ArrowRight className="h-3 w-3" />
            </Button>
          </CardHeader>
          <CardContent>
            {data.recentImports.length === 0 ? (
              <EmptyState icon={UploadIcon} title="No imports yet" description="Upload a student CSV or bank statement to get started." />
            ) : (
              <ScrollArea className="max-h-64">
                <div className="space-y-2">
                  {data.recentImports.map(imp => (
                    <div key={imp.id} className="flex items-center justify-between gap-2 rounded-md border p-2.5 text-sm">
                      <div className="min-w-0 flex items-center gap-2">
                        <UploadIcon className="h-4 w-4 text-muted-foreground shrink-0" />
                        <div className="min-w-0">
                          <p className="font-medium truncate">{imp.fileName || imp.type}</p>
                          <p className="text-xs text-muted-foreground">{fmtDate(imp.createdAt)} · {imp.committedRows}/{imp.totalRows} rows</p>
                        </div>
                      </div>
                      <StatusBadge status={imp.status} />
                    </div>
                  ))}
                </div>
              </ScrollArea>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3 flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle className="text-base">Recent Corrections</CardTitle>
              <CardDescription className="text-xs">Latest financial actions (audit).</CardDescription>
            </div>
            <Button variant="ghost" size="sm" className="gap-1 text-xs" onClick={() => onNavigate('audit')}>
              View all <ArrowRight className="h-3 w-3" />
            </Button>
          </CardHeader>
          <CardContent>
            {data.recentCorrections.length === 0 ? (
              <EmptyState icon={ScrollText} title="No actions yet" description="Match a payment to see it logged here." />
            ) : (
              <ScrollArea className="max-h-64">
                <div className="space-y-2">
                  {data.recentCorrections.map(a => (
                    <div key={a.id} className="flex items-center justify-between gap-2 rounded-md border p-2.5 text-sm">
                      <div className="min-w-0 flex items-center gap-2">
                        <div className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
                        <div className="min-w-0">
                          <p className="font-medium truncate">{a.action.replace(/_/g, ' ')}</p>
                          <p className="text-xs text-muted-foreground">{a.actorName} · {fmtDate(a.createdAt)}</p>
                        </div>
                      </div>
                      <code className="text-[10px] text-muted-foreground truncate max-w-[100px]">{a.entityId?.slice(-8) || '—'}</code>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function QuickActionCard({
  icon: Icon, label, description, onClick, accent,
}: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  description: string
  onClick: () => void
  accent?: 'default' | 'emerald' | 'amber' | 'blue'
}) {
  const accentMap = {
    default: 'bg-muted/60 text-muted-foreground group-hover:bg-muted',
    emerald: 'bg-emerald-50 text-emerald-600 group-hover:bg-emerald-100 dark:bg-emerald-950/30 dark:group-hover:bg-emerald-950/50',
    amber: 'bg-amber-50 text-amber-600 group-hover:bg-amber-100 dark:bg-amber-950/30 dark:group-hover:bg-amber-950/50',
    blue: 'bg-blue-50 text-blue-600 group-hover:bg-blue-100 dark:bg-blue-950/30 dark:group-hover:bg-blue-950/50',
  }
  return (
    <button onClick={onClick} className="group text-left">
      <Card className="overflow-hidden transition-all duration-200 hover:shadow-md hover:border-muted-foreground/30 hover:-translate-y-0.5">
        <CardContent className="p-4 flex items-center gap-3">
          <div className={cn('rounded-lg p-2.5 shrink-0 transition-colors', accentMap[accent || 'default'])}>
            <Icon className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold">{label}</p>
            <p className="text-[11px] text-muted-foreground truncate">{description}</p>
          </div>
          <ArrowRight className="h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all ml-auto shrink-0" />
        </CardContent>
      </Card>
    </button>
  )
}
