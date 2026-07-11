'use client'
import { useEffect, useMemo, useState, useCallback } from 'react'
import { api, inr, fmtDate, fmtDateTime, type ViewKey } from '@/lib/api'
import { EmptyState, LoadingState, ErrorState } from '@/components/shared/states'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Table, TableHeader, TableBody, TableHead, TableRow, TableCell,
} from '@/components/ui/table'
import { toast } from 'sonner'
import {
  Wallet, FileWarning, Clock, Layers, Users, CreditCard, Timer, Copy,
  ClipboardList, Play, Download, RefreshCw, FileSpreadsheet, BarChart3,
} from 'lucide-react'
import { cn } from '@/lib/utils'

// ───────────────────────── Report catalogue ─────────────────────────

type ReportType =
  | 'collection-summary' | 'unmatched-payments' | 'exception-aging'
  | 'batch-wise-dues' | 'staff-resolution' | 'payment-source-breakdown'
  | 'avg-reconciliation-time' | 'duplicate-payments' | 'students-list'

interface ReportMeta {
  type: ReportType
  title: string
  description: string
  icon: React.ComponentType<{ className?: string }>
}

const REPORTS: ReportMeta[] = [
  { type: 'collection-summary', title: 'Collection Summary', description: 'Total collected, due, outstanding, and counts.', icon: Wallet },
  { type: 'unmatched-payments', title: 'Unmatched Payments', description: 'Payments not yet linked to a student.', icon: FileWarning },
  { type: 'exception-aging', title: 'Exception Aging', description: 'Open exceptions grouped by age in hours.', icon: Clock },
  { type: 'batch-wise-dues', title: 'Batch-wise Dues', description: 'Collected vs due per batch.', icon: Layers },
  { type: 'staff-resolution', title: 'Staff Resolution', description: 'Resolution rate per assigned staff member.', icon: Users },
  { type: 'payment-source-breakdown', title: 'Payment Source Breakdown', description: 'Count and amount by payment source.', icon: CreditCard },
  { type: 'avg-reconciliation-time', title: 'Avg Reconciliation Time', description: 'Mean hours from receipt to confirmation.', icon: Timer },
  { type: 'duplicate-payments', title: 'Duplicate Payments', description: 'Payments sharing the same UTR.', icon: Copy },
  { type: 'students-list', title: 'Students Master List', description: 'Roster of all students with codes and batches.', icon: ClipboardList },
]

// ───────────────────────── Response types ─────────────────────────

interface ReportResponse {
  title: string
  rows: Record<string, unknown>[]
  counts: {
    payments: number; feeInstances: number; exceptions: number; students: number
    branches?: number; auditLogs?: number; messageLogs?: number; imports?: number
  }
}

// ───────────────────────── Main view ─────────────────────────

export function ReportsView() {
  const [activeType, setActiveType] = useState<ReportType | null>(null)
  const [data, setData] = useState<ReportResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [downloading, setDownloading] = useState<string | null>(null)

  const run = useCallback(async (type: ReportType) => {
    setLoading(true); setError(null); setActiveType(type)
    try {
      const res = await api<ReportResponse>(`/api/reports/${type}`)
      setData(res)
    } catch (e: any) {
      setError(e.message); setData(null)
    } finally {
      setLoading(false)
    }
  }, [])

  const downloadCsv = useCallback(async (type: ReportType) => {
    setDownloading(type)
    try {
      const res = await fetch(`/api/reports/${type}?format=csv`, { credentials: 'same-origin' })
      if (!res.ok) {
        let msg = `Export failed (${res.status})`
        try { const j = await res.json(); msg = j.error || msg } catch { /* noop */ }
        throw new Error(msg)
      }
      const text = await res.text()
      const blob = new Blob([text], { type: 'text/csv' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${type}.csv`
      a.click()
      URL.revokeObjectURL(url)
      toast.success('CSV downloaded', { description: `${type}.csv` })
    } catch (e: any) {
      toast.error('Failed to export CSV', { description: e.message })
    } finally {
      setDownloading(null)
    }
  }, [])

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Reports</h1>
          <p className="text-xs text-muted-foreground mt-0.5">Run operational reports and export to CSV for accounting.</p>
        </div>
        <Badge variant="outline" className="gap-1.5 self-start text-xs h-6">
          <FileSpreadsheet className="h-3 w-3" /> CSV export on every report
        </Badge>
      </div>

      {/* Report cards grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {REPORTS.map(r => {
          const Icon = r.icon
          const isActive = activeType === r.type
          return (
            <div
              key={r.type}
              className={cn(
                'rounded-lg border bg-card p-4 flex flex-col gap-3 hover:bg-muted/30 transition-colors',
                isActive && 'ring-2 ring-emerald-500/40',
              )}
            >
              <div className="flex items-start gap-3">
                <div className="rounded-md bg-muted p-2 shrink-0 text-emerald-600">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{r.title}</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">{r.description}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 mt-auto pt-1">
                <Button
                  size="sm"
                  variant={isActive ? 'default' : 'outline'}
                  className="h-8 gap-1.5 text-xs flex-1"
                  onClick={() => run(r.type)}
                  disabled={loading && activeType === r.type}
                >
                  <Play className="h-3 w-3" />
                  {loading && activeType === r.type ? 'Running…' : 'Run'}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1.5 text-xs"
                  onClick={() => downloadCsv(r.type)}
                  disabled={downloading === r.type}
                >
                  <Download className="h-3 w-3" />
                  {downloading === r.type ? '…' : 'CSV'}
                </Button>
              </div>
            </div>
          )
        })}
      </div>

      {/* Result table */}
      {!activeType ? (
        <div className="rounded-lg border bg-card">
          <EmptyState
            icon={BarChart3}
            title="No report selected"
            description="Click “Run” on any report card above to view its table here."
          />
        </div>
      ) : (
        <ReportResult
          meta={REPORTS.find(r => r.type === activeType)!}
          data={data}
          loading={loading}
          error={error}
          onRetry={() => run(activeType)}
          onRefresh={() => run(activeType)}
        />
      )}
    </div>
  )
}

// ───────────────────────── Result table ─────────────────────────

function ReportResult({
  meta, data, loading, error, onRetry, onRefresh,
}: {
  meta: ReportMeta
  data: ReportResponse | null
  loading: boolean
  error: string | null
  onRetry: () => void
  onRefresh: () => void
}) {
  const Icon = meta.icon
  const counts = data?.counts
  const rows = data?.rows || []
  const columns = rows.length ? Object.keys(rows[0]) : []

  return (
    <div className="space-y-3">
      {/* Counts bar */}
      {counts && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <CountChip label="Payments" value={counts.payments} />
          <CountChip label="Fee Instances" value={counts.feeInstances} />
          <CountChip label="Exceptions" value={counts.exceptions} />
          <CountChip label="Students" value={counts.students} />
        </div>
      )}

      <div className="rounded-lg border bg-card">
        <div className="px-4 py-3 border-b flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="rounded-md bg-muted p-1.5 text-emerald-600 shrink-0"><Icon className="h-4 w-4" /></div>
            <div className="min-w-0">
              <p className="text-sm font-medium truncate">{meta.title}</p>
              <p className="text-[11px] text-muted-foreground tabular-nums">
                {rows.length} row{rows.length === 1 ? '' : 's'}{columns.length ? ` · ${columns.length} column${columns.length === 1 ? '' : 's'}` : ''}
              </p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={onRefresh} className="gap-1.5 h-8 text-xs shrink-0">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </Button>
        </div>
        <div className="p-0">
          {loading ? (
            <div className="p-4"><LoadingState rows={6} /></div>
          ) : error ? (
            <ErrorState message={error} onRetry={onRetry} />
          ) : rows.length === 0 ? (
            <EmptyState
              icon={Icon}
              title="No rows returned"
              description="This report returned no data for the current workspace."
            />
          ) : (
            <ScrollArea className="max-h-[60vh]">
              <div className="min-w-max">
                <Table>
                  <TableHeader>
                    <TableRow>
                      {columns.map(c => (
                        <TableHead key={c} className="text-[10px] uppercase tracking-wider text-muted-foreground capitalize">{c.replace(/_/g, ' ')}</TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row, i) => (
                      <TableRow key={i}>
                        {columns.map(c => (
                          <TableCell key={c} className="text-[13px]">
                            <Cell value={row[c]} column={c} />
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </ScrollArea>
          )}
        </div>
      </div>
    </div>
  )
}

function CountChip({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border bg-card p-2.5">
      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="text-base font-semibold tabular-nums mt-0.5">{value.toLocaleString('en-IN')}</p>
    </div>
  )
}

// ───────────────────────── Generic cell renderer ─────────────────────────

const CURRENCY_COLUMNS = new Set([
  'amount', 'value', 'totalDue', 'collected', 'remaining', 'outstanding',
  'paid_amount', 'total_amount', 'due',
])
const DATE_COLUMNS = new Set([
  'paidAt', 'createdAt', 'sentAt', 'date', 'due_date', 'promise_date', 'updatedAt',
])
const DATETIME_COLUMNS = new Set(['sentAt', 'confirmedAt'])

function Cell({ value, column }: { value: unknown; column: string }) {
  if (value === null || value === undefined || value === '') {
    return <span className="text-muted-foreground">—</span>
  }
  // Boolean
  if (typeof value === 'boolean') {
    return value ? <Badge variant="outline" className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200 h-5">Yes</Badge>
                 : <Badge variant="outline" className="text-[10px] bg-slate-50 text-slate-600 border-slate-200 h-5">No</Badge>
  }
  // Currency
  if (CURRENCY_COLUMNS.has(column) && typeof value === 'number') {
    return <span className="tabular-nums font-medium">{inr(value)}</span>
  }
  // DateTime (ISO strings from API serialize as ISO)
  if (DATETIME_COLUMNS.has(column) && typeof value === 'string') {
    return <span className="text-xs text-muted-foreground tabular-nums">{fmtDateTime(value)}</span>
  }
  // Date
  if (DATE_COLUMNS.has(column) && typeof value === 'string') {
    return <span className="text-xs text-muted-foreground tabular-nums">{fmtDate(value)}</span>
  }
  // Number
  if (typeof value === 'number') {
    return <span className="tabular-nums">{value.toLocaleString('en-IN')}</span>
  }
  // String
  const str = String(value)
  // Detect ISO date strings dynamically
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(str)) {
    return <span className="text-xs text-muted-foreground tabular-nums">{fmtDateTime(str)}</span>
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return <span className="text-xs text-muted-foreground tabular-nums">{fmtDate(str)}</span>
  }
  return <span className="break-words">{str}</span>
}
