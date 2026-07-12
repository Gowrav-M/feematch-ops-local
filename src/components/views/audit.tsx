'use client'
import { Fragment, useEffect, useState, useMemo, useCallback } from 'react'
import { api, fmtDateTime } from '@/lib/api'
import { EmptyState, LoadingState, ErrorState, TableSkeleton } from '@/components/shared/states'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { toast } from 'sonner'
import {
  Download, Search, ChevronDown, ChevronRight, ScrollText, Lock,
} from 'lucide-react'
import { cn } from '@/lib/utils'

interface AuditEntry {
  id: string
  actorName: string | null
  actorRole: string | null
  action: string
  entityType: string
  entityId: string | null
  before: string | null
  after: string | null
  ipAddress: string | null
  createdAt: string
}

const ACTION_FILTERS: { value: string; label: string }[] = [
  { value: 'all', label: 'All actions' },
  { value: 'payment.match.confirm', label: 'payment.match.confirm' },
  { value: 'payment.split', label: 'payment.split' },
  { value: 'payment.duplicate', label: 'payment.duplicate' },
  { value: 'payment.refund', label: 'payment.refund' },
  { value: 'fee_instance.update', label: 'fee_instance.update' },
  { value: 'student.create', label: 'student.create' },
  { value: 'import.commit', label: 'import.commit' },
  { value: 'import.rollback', label: 'import.rollback' },
  { value: 'settings.update', label: 'settings.update' },
  { value: 'screenshot.upload', label: 'screenshot.upload' },
  { value: 'message.send', label: 'message.send' },
  { value: 'webhook', label: 'webhook' },
]

const ENTITY_FILTERS: { value: string; label: string }[] = [
  { value: 'all', label: 'All entity types' },
  { value: 'payment', label: 'payment' },
  { value: 'student', label: 'student' },
  { value: 'fee_instance', label: 'fee_instance' },
  { value: 'exception', label: 'exception' },
  { value: 'message', label: 'message' },
  { value: 'import', label: 'import' },
  { value: 'screenshot', label: 'screenshot' },
  { value: 'organization', label: 'organization' },
]

/** Coloured dot for an action code. */
function actionDotColor(action: string): string {
  if (action.includes('confirm') || action.includes('match')) return 'bg-emerald-500'
  if (action.includes('update')) return 'bg-amber-500'
  if (action.includes('duplicate') || action.includes('refund') || action.includes('delete') || action.includes('rollback')) return 'bg-red-500'
  if (action.includes('import') || action.includes('webhook')) return 'bg-blue-500'
  return 'bg-slate-400'
}

function roleBadgeClass(role: string | null): string {
  switch (role) {
    case 'owner': return 'bg-emerald-100 text-emerald-800 border-emerald-200'
    case 'admin': return 'bg-emerald-50 text-emerald-700 border-emerald-200'
    case 'accountant': return 'bg-amber-100 text-amber-800 border-amber-200'
    case 'reviewer': return 'bg-slate-100 text-slate-700 border-slate-200'
    case 'read_only': return 'bg-slate-50 text-slate-600 border-slate-200'
    default: return 'bg-slate-100 text-slate-600 border-slate-200'
  }
}

/** Pretty-print a JSON string payload from the audit log. */
function prettyJson(s: string | null): string | null {
  if (!s) return null
  try { return JSON.stringify(JSON.parse(s), null, 2) } catch { return s }
}

/** Build a CSV string and trigger a client-side download. */
function exportCsv(rows: AuditEntry[]) {
  const headers = ['id', 'createdAt', 'actorName', 'actorRole', 'action', 'entityType', 'entityId', 'before', 'after', 'ipAddress']
  const esc = (v: unknown) => {
    if (v == null) return ''
    const s = String(v).replace(/"/g, '""')
    return `"${s}"`
  }
  const lines = [headers.join(',')]
  for (const r of rows) {
    lines.push([
      esc(r.id), esc(r.createdAt), esc(r.actorName), esc(r.actorRole),
      esc(r.action), esc(r.entityType), esc(r.entityId), esc(r.before), esc(r.after), esc(r.ipAddress),
    ].join(','))
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `audit-log-${new Date().toISOString().slice(0, 10)}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
  toast.success(`Exported ${rows.length} audit ${rows.length === 1 ? 'entry' : 'entries'}`)
}

export function AuditView() {
  const [rows, setRows] = useState<AuditEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [actionFilter, setActionFilter] = useState('all')
  const [entityFilter, setEntityFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  const load = useCallback(() => {
    setLoading(true); setError(null)
    const params = new URLSearchParams()
    if (actionFilter !== 'all') params.set('action', actionFilter)
    if (entityFilter !== 'all') params.set('entityType', entityFilter)
    api<AuditEntry[]>(`/api/audit${params.toString() ? `?${params.toString()}` : ''}`)
      .then(setRows)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [actionFilter, entityFilter])

  useEffect(() => { load() }, [load])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return rows
    return rows.filter(
      (r) =>
        (r.actorName?.toLowerCase().includes(q) ?? false) ||
        (r.entityId?.toLowerCase().includes(q) ?? false)
    )
  }, [rows, search])

  const toggle = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Audit Log</h1>
          <p className="text-xs text-muted-foreground mt-0.5">Append-only record of every financial and system action.</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5 h-8 text-xs"
          onClick={() => exportCsv(filtered)}
          disabled={filtered.length === 0}
        >
          <Download className="h-3.5 w-3.5" /> Export CSV
        </Button>
      </div>

      {/* Immutable note — flat info panel */}
      <div className="rounded-md border bg-muted/20 px-4 py-3 flex items-start gap-3">
        <Lock className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
        <div className="min-w-0">
          <p className="text-xs font-semibold">Immutable record</p>
          <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
            This log is immutable. Every match confirmation, split, waiver, refund, import, settings change,
            and webhook event is recorded here.
          </p>
        </div>
      </div>

      {/* Filter bar */}
      <div className="rounded-lg border bg-card p-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
          <div className="md:col-span-4">
            <Select value={actionFilter} onValueChange={setActionFilter}>
              <SelectTrigger className="w-full h-8 text-xs" aria-label="Select option"><SelectValue placeholder="Action" /></SelectTrigger>
              <SelectContent>
                {ACTION_FILTERS.map((f) => (
                  <SelectItem key={f.value} value={f.value} className="text-xs font-mono">{f.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="md:col-span-4">
            <Select value={entityFilter} onValueChange={setEntityFilter}>
              <SelectTrigger className="w-full h-8 text-xs" aria-label="Select option"><SelectValue placeholder="Entity type" /></SelectTrigger>
              <SelectContent>
                {ENTITY_FILTERS.map((f) => (
                  <SelectItem key={f.value} value={f.value} className="text-xs font-mono">{f.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="md:col-span-4 relative">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search actor or entity id…"
              className="h-8 pl-8 text-xs"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-lg border bg-card">
        <div
          className={cn(
            'p-0',
            // Target the shadcn Table's internal wrapper div so it becomes the
            // scroll container — enables the sticky header + styled scrollbar.
            '[&_[data-slot=table-container]]:max-h-[calc(100vh-320px)]',
            '[&_[data-slot=table-container]]:overflow-auto',
            '[&_[data-slot=table-container]::-webkit-scrollbar]:w-2',
            '[&_[data-slot=table-container]::-webkit-scrollbar-track]:bg-transparent',
            '[&_[data-slot=table-container]::-webkit-scrollbar-thumb]:rounded-full',
            '[&_[data-slot=table-container]::-webkit-scrollbar-thumb]:bg-muted-foreground/30',
            '[&_[data-slot=table-container]::-webkit-scrollbar-thumb:hover]:bg-muted-foreground/50',
          )}
        >
          {loading ? (
            <div className="p-4"><TableSkeleton rows={8} cols={5} /></div>
          ) : error ? (
            <ErrorState message={error} onRetry={load} />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={ScrollText}
              title="No audit entries"
              description="No entries match these filters. Adjust the action or entity type filter above."
            />
          ) : (
            <Table>
              <TableHeader className="sticky top-0 z-10 bg-card">
                <TableRow>
                  <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground w-[160px]">Timestamp</TableHead>
                  <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground">Actor</TableHead>
                  <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground">Action</TableHead>
                  <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground hidden md:table-cell">Entity Type</TableHead>
                  <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground">Entity ID</TableHead>
                  <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground w-10 text-right">Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((r) => {
                  const isOpen = expanded.has(r.id)
                  const before = prettyJson(r.before)
                  const after = prettyJson(r.after)
                  return (
                    <Fragment key={r.id}>
                      <TableRow className="border-b">
                        <TableCell className="text-[13px] text-muted-foreground tabular-nums whitespace-nowrap align-top">
                          {fmtDateTime(r.createdAt)}
                        </TableCell>
                        <TableCell className="text-[13px] align-top">
                          <div className="flex flex-col gap-1">
                            <span className="font-medium text-foreground">{r.actorName || 'System'}</span>
                            {r.actorRole && (
                              <Badge variant="outline" className={cn('text-[10px] px-1.5 py-0 h-5 w-fit capitalize', roleBadgeClass(r.actorRole))}>
                                {r.actorRole.replace(/_/g, ' ')}
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-[13px] align-top">
                          <div className="flex items-center gap-1.5">
                            <span className={cn('h-1.5 w-1.5 rounded-full shrink-0 mt-0.5', actionDotColor(r.action))} />
                            <code className="font-mono text-[11px]">{r.action}</code>
                          </div>
                        </TableCell>
                        <TableCell className="text-[13px] hidden md:table-cell align-top">
                          <code className="font-mono text-[11px] text-muted-foreground">{r.entityType}</code>
                        </TableCell>
                        <TableCell className="text-[13px] align-top">
                          {r.entityId ? (
                            <code className="font-mono text-[11px] text-muted-foreground tabular-nums" title={r.entityId}>
                              …{r.entityId.slice(-12)}
                            </code>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right align-top">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 w-7 p-0"
                            onClick={() => toggle(r.id)}
                            aria-label={isOpen ? 'Collapse details' : 'Expand details'}
                            aria-expanded={isOpen}
                          >
                            {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                          </Button>
                        </TableCell>
                      </TableRow>
                      {isOpen && (
                        <TableRow className="bg-muted/20 border-b">
                          <TableCell colSpan={6} className="p-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              <div>
                                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">Before</p>
                                <pre className="text-[11px] leading-relaxed font-mono bg-background border rounded-md p-2.5 overflow-auto max-h-64 whitespace-pre-wrap break-all">
                                  {before || '—'}
                                </pre>
                              </div>
                              <div>
                                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">After</p>
                                <pre className="text-[11px] leading-relaxed font-mono bg-background border rounded-md p-2.5 overflow-auto max-h-64 whitespace-pre-wrap break-all">
                                  {after || '—'}
                                </pre>
                              </div>
                            </div>
                            {r.ipAddress && (
                              <p className="text-[10px] text-muted-foreground mt-2.5">
                                Source IP: <code className="font-mono">{r.ipAddress}</code>
                              </p>
                            )}
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </div>
      </div>

      {/* Count footer */}
      {!loading && !error && filtered.length > 0 && (
        <p className="text-xs text-muted-foreground text-center tabular-nums">
          Showing {filtered.length} {filtered.length === 1 ? 'entry' : 'entries'}
          {search && filtered.length !== rows.length ? ` of ${rows.length} (filtered by search)` : ''}
        </p>
      )}
    </div>
  )
}
