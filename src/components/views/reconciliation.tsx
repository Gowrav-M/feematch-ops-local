'use client'
import { useEffect, useState, useCallback, useRef } from 'react'
import { api, inr, fmtDate, fmtDateTime, type ViewKey } from '@/lib/api'
import { StatusBadge } from '@/components/shared/status-badge'
import { ConfidenceMeter, ConfidencePill } from '@/components/shared/confidence-meter'
import { EmptyState, LoadingState, ErrorState } from '@/components/shared/states'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog'
import { toast } from 'sonner'
import {
  Search, Filter, GitCompareArrows, CheckCircle2, XCircle, Split, Copy, RotateCcw,
  HelpCircle, StickyNote, AlertTriangle, Inbox, Clock, Image as ImageIcon,
  ShieldCheck, FileWarning, ChevronRight, RefreshCw, Keyboard, Zap,
  ArrowRight, Building2, Phone, Hash,
} from 'lucide-react'
import { cn } from '@/lib/utils'

interface Payment {
  id: string; type: string; amount: number; payerName: string | null; payerPhone: string | null
  utr: string | null; reference: string | null; paidAt: string; status: string; notes: string | null
  source?: { id: string; label: string; type: string } | null
  matches?: { id: string; status: string; confirmedAt?: string | null; student: { id: string; name: string; studentCode: string } }[]
  exceptions?: { id: string; type: string; severity: string; status: string; suggestedAction: string | null }[]
  screenshots?: { id: string; storagePath: string; status: string; extracted: { field: string; value: string; confidence: number; verified: boolean }[] }[]
  bankTransactions?: { id: string; amount: number; payerName: string | null; utr: string | null; date: string; reconciled: boolean }[]
}

interface Suggestion {
  studentId: string; studentName: string; studentCode: string; batchName: string | null; branchName: string | null
  score: number; requiresReview: boolean; openBalance: number
  reasons: { rule: string; weight: number; detail: string; positive: boolean }[]
  conflicts: { rule: string; weight: number; detail: string; positive: boolean }[]
  suggestionId: string
}

interface PaymentDetail {
  payment: Payment & {
    bankTransactions?: { id: string; amount: number; payerName: string | null; utr: string | null; date: string; reconciled: boolean }[]
    messageLogs?: { id: string; templateKey: string; body: string; deliveryState: string }[]
  }
  suggestions: Suggestion[]
}

// ─── Source-of-truth classification ───
function SourceBadge({ type, hasBankMatch, hasScreenshot }: { type: string; hasBankMatch?: boolean; hasScreenshot?: boolean }) {
  if (type === 'gateway') return <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700"><ShieldCheck className="h-3 w-3" /> Gateway verified</span>
  if (type === 'bank' && hasBankMatch) return <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700"><ShieldCheck className="h-3 w-3" /> Bank verified</span>
  if (type === 'manual') return <span className="inline-flex items-center gap-1 text-[10px] font-medium text-blue-700"><ShieldCheck className="h-3 w-3" /> Manual entry</span>
  if (hasScreenshot) return <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500"><ImageIcon className="h-3 w-3" /> Screenshot only</span>
  return <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-800"><Clock className="h-3 w-3" /> Unverified</span>
}

export function ReconciliationView() {
  const [tab, setTab] = useState<'queue' | 'exceptions'>('queue')
  const [payments, setPayments] = useState<Payment[]>([])
  const [exceptions, setExceptions] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [filters, setFilters] = useState({ status: 'all', source: 'all', search: '' })
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [batchOpen, setBatchOpen] = useState(false)
  const matchActionsRef = useRef<{ confirmTop: () => void; rejectAll: () => void; openSplit: () => void } | null>(null)

  const load = useCallback(() => {
    setLoading(true); setError(null)
    Promise.all([
      api<Payment[]>(`/api/payments?status=${filters.status}&source=${filters.source}&search=${encodeURIComponent(filters.search)}`),
      api<any[]>(`/api/exceptions`),
    ]).then(([p, e]) => {
      setPayments(p); setExceptions(e)
      // Only auto-select the first payment on desktop (width >= 1024 / lg).
      // On mobile, the sequential workflow should start at the Queue step
      // so the user can pick a payment rather than being jumped to Evidence.
      if (!selectedId && p.length && typeof window !== 'undefined' && window.innerWidth >= 1024) setSelectedId(p[0].id)
    }).catch(e => setError(e.message)).finally(() => setLoading(false))
  }, [filters, selectedId])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (tab !== 'queue') return
      const target = e.target as HTMLElement
      const isTyping = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable || target.getAttribute('role') === 'combobox'
      if (isTyping) return
      if (e.key === 'j' || e.key === 'J' || e.key === 'ArrowDown') { e.preventDefault(); const idx = payments.findIndex(p => p.id === selectedId); if (payments[idx + 1]) setSelectedId(payments[idx + 1].id) }
      else if (e.key === 'k' || e.key === 'K' || e.key === 'ArrowUp') { e.preventDefault(); const idx = payments.findIndex(p => p.id === selectedId); if (payments[idx - 1]) setSelectedId(payments[idx - 1].id) }
      else if (e.key === '?') { e.preventDefault(); setShortcutsOpen(o => !o) }
      else if (e.key === 'c' || e.key === 'C') { e.preventDefault(); matchActionsRef.current?.confirmTop() }
      else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); matchActionsRef.current?.rejectAll() }
      else if (e.key === 's' || e.key === 'S') { e.preventDefault(); matchActionsRef.current?.openSplit() }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [payments, selectedId, tab])

  const advanceToNext = useCallback(() => {
    const idx = payments.findIndex(p => p.id === selectedId)
    for (let i = idx + 1; i < payments.length; i++) {
      if (payments[i].status !== 'matched' && payments[i].status !== 'split' && payments[i].status !== 'duplicate' && payments[i].status !== 'refund') { setSelectedId(payments[i].id); return }
    }
    load()
  }, [payments, selectedId, load])

  if (loading && payments.length === 0) return <LoadingState rows={6} />
  if (error) return <ErrorState message={error} onRetry={load} />

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Reconciliation</h1>
          <p className="text-xs text-muted-foreground mt-0.5">Match incoming payments to students — every change is audit-logged</p>
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="sm" onClick={() => setBatchOpen(true)} className="gap-1.5 text-xs h-7 text-emerald-700 border-emerald-200 hover:bg-emerald-50">
            <Zap className="h-3 w-3" /> <span className="hidden sm:inline">Batch</span>
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setShortcutsOpen(true)} className="gap-1 text-xs h-7">
            <Keyboard className="h-3 w-3" /><kbd className="rounded bg-muted px-1 text-[9px] font-mono">?</kbd>
          </Button>
          <Button variant="outline" size="sm" onClick={load} className="gap-1.5 text-xs h-7" aria-label="Refresh"><RefreshCw className="h-3 w-3" /></Button>
        </div>
      </div>

      {/* Keyboard hint */}
      <div className="hidden md:flex items-center gap-3 text-[10px] text-muted-foreground">
        <span className="flex items-center gap-0.5"><kbd className="rounded bg-muted px-1 py-0.5 font-mono">J</kbd> next</span>
        <span className="flex items-center gap-0.5"><kbd className="rounded bg-muted px-1 py-0.5 font-mono">K</kbd> prev</span>
        <span className="flex items-center gap-0.5"><kbd className="rounded bg-muted px-1 py-0.5 font-mono text-emerald-600">C</kbd> confirm</span>
        <span className="flex items-center gap-0.5"><kbd className="rounded bg-muted px-1 py-0.5 font-mono text-red-600">R</kbd> reject</span>
        <span className="flex items-center gap-0.5"><kbd className="rounded bg-muted px-1 py-0.5 font-mono text-blue-600">S</kbd> split</span>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as any)}>
        <TabsList className="h-7">
          <TabsTrigger value="queue" className="text-xs gap-1.5 h-6">Queue <span className="tabular-nums text-muted-foreground">({payments.length})</span></TabsTrigger>
          <TabsTrigger value="exceptions" className="text-xs gap-1.5 h-6">Exceptions <span className="tabular-nums text-muted-foreground">({exceptions.filter(e => e.status !== 'closed' && e.status !== 'resolved').length})</span></TabsTrigger>
        </TabsList>

        <TabsContent value="queue" className="mt-3">
          {/* Desktop: 3-panel — completely removed from DOM on mobile to
              prevent zero-height collapsed children from blocking layout.
              On mobile only the MobileReconciliation flow below renders. */}
          <div className="hidden lg:grid lg:grid-cols-12 gap-3 h-[calc(100vh-200px)]">
            <div className="col-span-3 h-full min-h-0 overflow-hidden">
              <PaymentQueue payments={payments} filters={filters} setFilters={setFilters} selectedId={selectedId} onSelect={setSelectedId} />
            </div>
            <div className="col-span-6 h-full min-h-0 overflow-hidden">
              {selectedId ? <PaymentDetailPanel paymentId={selectedId} key={selectedId} onChanged={load} /> : <div className="rounded-lg border bg-card h-full flex items-center justify-center"><EmptyState icon={GitCompareArrows} title="Select a payment" description="Choose a payment from the queue to review evidence and matches." /></div>}
            </div>
            <div className="col-span-3 h-full min-h-0 overflow-hidden">
              {selectedId ? <MatchCandidatesPanel paymentId={selectedId} key={selectedId + '-m'} onChanged={load} onActionsReady={(a) => { matchActionsRef.current = a }} onMatched={advanceToNext} /> : <div className="rounded-lg border bg-card h-full flex items-center justify-center"><p className="text-xs text-muted-foreground text-center px-4">Match candidates appear here.</p></div>}
            </div>
          </div>

          {/* Mobile: sequential flow — visible on screens narrower than lg (1024px) */}
          <div className="block lg:hidden space-y-3">
            <MobileReconciliation payments={payments} filters={filters} setFilters={setFilters} selectedId={selectedId} onSelect={setSelectedId} onChanged={load} onActionsReady={(a) => { matchActionsRef.current = a }} onMatched={advanceToNext} />
          </div>
        </TabsContent>

        <TabsContent value="exceptions" className="mt-3">
          <ExceptionInbox exceptions={exceptions} onChanged={load} onSelectPayment={(pid) => { setSelectedId(pid); setTab('queue') }} />
        </TabsContent>
      </Tabs>

      {/* Dialogs */}
      <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
        <DialogContent className="max-w-md" aria-describedby={undefined}>
          <DialogHeader><DialogTitle className="flex items-center gap-2 text-sm"><Keyboard className="h-4 w-4" /> Keyboard Shortcuts</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">Navigation</p>
              <div className="space-y-1 text-xs">
                <div className="flex justify-between"><span>Next payment</span><kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono">J</kbd></div>
                <div className="flex justify-between"><span>Previous payment</span><kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono">K</kbd></div>
              </div>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">Match Actions</p>
              <div className="space-y-1 text-xs">
                <div className="flex justify-between"><span className="text-emerald-700">Confirm top match</span><kbd className="rounded border bg-emerald-50 text-emerald-700 px-1.5 py-0.5 font-mono">C</kbd></div>
                <div className="flex justify-between"><span className="text-red-700">Reject suggestions</span><kbd className="rounded border bg-red-50 text-red-700 px-1.5 py-0.5 font-mono">R</kbd></div>
                <div className="flex justify-between"><span className="text-blue-700">Open split dialog</span><kbd className="rounded border bg-blue-50 text-blue-700 px-1.5 py-0.5 font-mono">S</kbd></div>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <BatchConfirmDialog open={batchOpen} onOpenChange={setBatchOpen} onDone={load} />
    </div>
  )
}

// ─── Payment Queue (dense, fast, keyboard-friendly) ───
function PaymentQueue({ payments, filters, setFilters, selectedId, onSelect }: {
  payments: Payment[]; filters: any; setFilters: (f: any) => void; selectedId: string | null; onSelect: (id: string) => void
}) {
  return (
    <div className="rounded-lg border bg-card flex flex-col overflow-hidden h-full max-h-[calc(100vh-220px)]">
      <div className="p-2.5 border-b space-y-2">
        <div className="relative">
          <Search className="absolute left-2 top-1.5 h-3 w-3 text-muted-foreground" />
          <Input placeholder="Search payer, UTR…" className="h-7 pl-7 text-xs" value={filters.search} onChange={(e) => setFilters({ ...filters, search: e.target.value })} />
        </div>
        <div className="flex gap-1">
          <Select value={filters.status} onValueChange={(v) => setFilters({ ...filters, status: v })}>
            <SelectTrigger className="h-7 text-xs flex-1" aria-label="Filter by status"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">All</SelectItem><SelectItem value="unmatched">Unmatched</SelectItem><SelectItem value="matched">Matched</SelectItem><SelectItem value="unresolved">Unresolved</SelectItem><SelectItem value="duplicate">Duplicate</SelectItem><SelectItem value="refund">Refund</SelectItem></SelectContent>
          </Select>
          <Select value={filters.source} onValueChange={(v) => setFilters({ ...filters, source: v })}>
            <SelectTrigger className="h-7 text-xs flex-1" aria-label="Filter by source"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">All sources</SelectItem><SelectItem value="bank">Bank</SelectItem><SelectItem value="upi">UPI</SelectItem><SelectItem value="gateway">Gateway</SelectItem><SelectItem value="manual">Manual</SelectItem></SelectContent>
          </Select>
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">
        {payments.length === 0 ? <EmptyState icon={Filter} title="No payments" description="No payments match these filters." /> : (
          <div className="divide-y">
            {payments.map(p => {
              const m = p.matches?.[0]
              return (
                <button key={p.id} onClick={() => onSelect(p.id)} className={cn('w-full text-left px-2.5 py-2 transition-colors', selectedId === p.id ? 'bg-secondary' : 'hover:bg-muted/40')}>
                  <div className="flex items-baseline justify-between gap-1.5">
                    <p className="text-[12px] font-medium truncate">{p.payerName || 'Unknown'}</p>
                    <p className="text-[12px] font-semibold tabular-nums shrink-0">{inr(p.amount)}</p>
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <SourceBadge type={p.type} hasBankMatch={!!p.bankTransactions} hasScreenshot={!!p.screenshots?.length} />
                    <span className="text-[10px] text-muted-foreground">· {fmtDate(p.paidAt)}</span>
                    {p.exceptions?.length ? <span className="text-[10px] text-red-600">· {p.exceptions.length} exc</span> : null}
                  </div>
                  {m && <p className="text-[10px] text-emerald-700 truncate mt-0.5">→ {m.student.name}</p>}
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Payment Detail (evidence canvas) ───
function PaymentDetailPanel({ paymentId, onChanged }: { paymentId: string; onChanged: () => void }) {
  const [data, setData] = useState<PaymentDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState('')

  const load = () => { setLoading(true); setError(null); api<PaymentDetail>(`/api/payments/${paymentId}`).then(setData).catch(e => setError(e.message)).finally(() => setLoading(false)) }
  useEffect(load, [paymentId])

  if (loading) return <div className="rounded-lg border bg-card h-full p-4"><LoadingState rows={4} /></div>
  if (error) return <div className="rounded-lg border bg-card h-full p-4"><ErrorState message={error} onRetry={load} /></div>
  if (!data) return null

  const { payment: p } = data
  const screenshot = p.screenshots?.[0]
  const recentMatch = p.matches?.find(m => m.status === 'confirmed' && m.confirmedAt && (Date.now() - new Date(m.confirmedAt).getTime()) < 5 * 60 * 1000)

  const act = async (action: string, body?: any) => { try { await api(`/api/payments/${paymentId}/action`, { method: 'POST', body: JSON.stringify({ action, ...body }) }); toast.success(`Action recorded`); onChanged(); load() } catch (e) { toast.error((e as Error).message) } }
  const addNote = async () => { if (!note.trim()) return; await act('note', { note }); setNote('') }
  const undoMatch = async () => { try { await api(`/api/payments/${paymentId}/undo-match`, { method: 'POST' }); toast.success('Match undone'); onChanged(); load() } catch (e) { toast.error((e as Error).message) } }

  return (
    <div className="rounded-lg border bg-card h-full flex flex-col overflow-hidden">
      {/* Header — amount as hero */}
      <div className="px-4 py-3 border-b">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-semibold tabular-nums tracking-tight">{inr(p.amount)}</span>
              <StatusBadge status={p.status} size="sm" />
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">
              {p.payerName || 'Unknown payer'} · {fmtDateTime(p.paidAt)} · {p.source?.label || p.type}
            </p>
          </div>
          {recentMatch && (
            <AlertDialog>
              <AlertDialogTrigger asChild><Button variant="outline" size="sm" className="gap-1 text-xs h-6 text-amber-700 border-amber-200 hover:bg-amber-50"><RotateCcw className="h-3 w-3" /> Undo</Button></AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader><AlertDialogTitle>Undo this match?</AlertDialogTitle><AlertDialogDescription>This will reverse the allocation and reset the payment to unmatched.</AlertDialogDescription></AlertDialogHeader>
                <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={(e) => { e.preventDefault(); undoMatch() }} className="bg-amber-600 hover:bg-amber-700">Undo match</AlertDialogAction></AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </div>

      {/* Scrollable evidence */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="p-4 space-y-4">
          {/* Source-of-truth classification */}
          <div className="flex items-center gap-2 flex-wrap">
            <SourceBadge type={p.type} hasBankMatch={!!p.bankTransactions?.length} hasScreenshot={!!screenshot} />
          </div>

          {/* Payment facts — verified data */}
          <div>
            <h4 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Payment Record</h4>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[12px]">
              <div><p className="text-[10px] text-muted-foreground">UTR / Reference</p><p className="font-mono text-[11px]">{p.utr || p.reference || '—'}</p></div>
              <div><p className="text-[10px] text-muted-foreground">Payer phone</p><p className="font-mono text-[11px]">{p.payerPhone || '—'}</p></div>
              <div><p className="text-[10px] text-muted-foreground">Source</p><p>{p.source?.label || p.type}</p></div>
              <div><p className="text-[10px] text-muted-foreground">Received</p><p className="tabular-nums">{fmtDateTime(p.paidAt)}</p></div>
            </div>
          </div>

          {/* Bank verification — distinct visual treatment for verified data */}
          {(p.bankTransactions?.length ?? 0) > 0 && (
            <div className="verified-surface rounded-md border p-2.5">
              <div className="flex items-center gap-1.5 mb-1.5">
                <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">Bank Statement Verified</span>
              </div>
              {p.bankTransactions?.map(bt => (
                <div key={bt.id} className="text-[11px] flex justify-between">
                  <span className="tabular-nums">{inr(bt.amount)} · {bt.payerName} · {fmtDate(bt.date)}</span>
                  <span className="text-emerald-800 text-[10px]">✓ reconciled</span>
                </div>
              ))}
            </div>
          )}

          {/* Exceptions — conflict treatment */}
          {(p.exceptions?.length ?? 0) > 0 && (
            <div className="conflict-surface rounded-md border p-2.5">
              <div className="flex items-center gap-1.5 mb-1.5">
                <AlertTriangle className="h-3 w-3 text-red-600" />
                <span className="text-[10px] font-semibold uppercase tracking-wider text-red-700">Exceptions</span>
              </div>
              {p.exceptions?.map(ex => (
                <div key={ex.id} className="text-[11px] mb-1">
                  <span className="font-medium capitalize">{ex.type.replace(/_/g, ' ')}</span>
                  {ex.suggestedAction && <p className="text-muted-foreground">{ex.suggestedAction}</p>}
                </div>
              ))}
            </div>
          )}

          {/* Screenshot — evidence treatment (distinct from verified) */}
          {screenshot && (
            <div className="evidence-surface rounded-md border p-2.5">
              <div className="flex items-center gap-1.5 mb-2">
                <ImageIcon className="h-3 w-3 text-slate-500" />
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-600">Screenshot Evidence</span>
                <span className="text-[9px] text-slate-400 ml-auto">Evidence only — not confirmation</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded overflow-hidden border">
                  <img src={screenshot.storagePath} alt="Payment screenshot" className="w-full h-auto max-h-32 object-contain" />
                </div>
                <div className="space-y-1">
                  {screenshot.extracted.map(f => (
                    <div key={f.field} className="flex items-center justify-between gap-1 text-[10px]">
                      <span className="text-muted-foreground capitalize">{f.field}</span>
                      <div className="flex items-center gap-1">
                        <span className="font-medium truncate max-w-[80px]">{f.value}</span>
                        <span className="text-[9px] tabular-nums text-slate-400">{Math.round(f.confidence * 100)}%</span>
                        {f.verified ? <CheckCircle2 className="h-2.5 w-2.5 text-emerald-500" /> : <Clock className="h-2.5 w-2.5 text-amber-500" />}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Notes */}
          {p.notes && <div><h4 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">Notes</h4><p className="text-[12px] rounded-md bg-muted p-2 whitespace-pre-wrap">{p.notes}</p></div>}

          {/* Actions */}
          <div>
            <h4 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">Actions</h4>
            <div className="grid grid-cols-2 gap-1.5">
              <Button variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={() => act('request_info')}><HelpCircle className="h-3 w-3" /> Request info</Button>
              <Button variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={() => act('unresolved')}><Clock className="h-3 w-3" /> Keep unresolved</Button>
              <AlertDialog>
                <AlertDialogTrigger asChild><Button variant="outline" size="sm" className="h-7 text-xs gap-1 text-purple-700"><Copy className="h-3 w-3" /> Mark duplicate</Button></AlertDialogTrigger>
                <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Mark as duplicate?</AlertDialogTitle><AlertDialogDescription>Flags the payment as duplicate and raises a critical exception.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => act('duplicate')}>Mark duplicate</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
              </AlertDialog>
              <AlertDialog>
                <AlertDialogTrigger asChild><Button variant="outline" size="sm" className="h-7 text-xs gap-1 text-pink-700"><RotateCcw className="h-3 w-3" /> Mark refund</Button></AlertDialogTrigger>
                <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Mark as refund?</AlertDialogTitle><AlertDialogDescription>Flags the payment for refund verification.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => act('refund')}>Mark refund</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
              </AlertDialog>
            </div>
            <div className="mt-1.5 flex gap-1.5">
              <Textarea placeholder="Add a note…" className="text-xs min-h-[32px] h-7" value={note} onChange={(e) => setNote(e.target.value)} />
              <Button variant="outline" size="sm" onClick={addNote} className="gap-1 shrink-0 h-7" aria-label="Add note"><StickyNote className="h-3 w-3" /></Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── Match Candidates (resolution workspace) ───
function MatchCandidatesPanel({ paymentId, onChanged, onActionsReady, onMatched }: {
  paymentId: string; onChanged: () => void; onActionsReady?: (a: any) => void; onMatched?: () => void
}) {
  const [data, setData] = useState<PaymentDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [splitOpen, setSplitOpen] = useState(false)

  const load = () => { setLoading(true); api<PaymentDetail>(`/api/payments/${paymentId}`).then(setData).catch(() => {}).finally(() => setLoading(false)) }
  useEffect(load, [paymentId])

  const confirm = async (studentId: string) => {
    try {
      await api(`/api/payments/${paymentId}/match`, { method: 'POST', body: JSON.stringify({ studentId }) })
      toast.success('Payment matched', { description: 'Auto-advancing…', duration: 2000 })
      onChanged()
      if (onMatched) setTimeout(() => onMatched(), 500); else load()
    } catch (e) { toast.error((e as Error).message) }
  }
  const reject = async () => { try { await api(`/api/payments/${paymentId}/action`, { method: 'POST', body: JSON.stringify({ action: 'reject_match' }) }); toast.success('Suggestions rejected'); load() } catch (e) { toast.error((e as Error).message) } }

  useEffect(() => {
    if (!data || data.suggestions.length === 0) return
    const top = data.suggestions[0]
    onActionsReady?.({ confirmTop: () => confirm(top.studentId), rejectAll: () => reject(), openSplit: () => setSplitOpen(true) })
    return () => onActionsReady?.({ confirmTop: () => {}, rejectAll: () => {}, openSplit: () => {} })
  }, [data])

  if (loading) return <div className="rounded-lg border bg-card p-4"><LoadingState rows={3} /></div>
  if (!data || data.suggestions.length === 0) return <div className="rounded-lg border bg-card flex items-center justify-center min-h-[200px]"><EmptyState icon={HelpCircle} title="No candidates" description="No students match. Request info or keep unresolved." /></div>

  return (
    <div className="rounded-lg border bg-card flex flex-col overflow-hidden max-h-[calc(100vh-280px)]">
      <div className="px-3 py-2 border-b">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Suggested Matches</h3>
        <p className="text-[9px] text-muted-foreground mt-0.5">AI suggests · humans confirm</p>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-2">
        {data.suggestions.map((s, idx) => (
          <div key={s.studentId} className={cn('rounded-md border p-2.5 transition-colors', idx === 0 && s.score >= 80 ? 'border-emerald-300 verified-surface' : s.score >= 80 ? 'border-emerald-200' : s.score >= 60 ? 'border-amber-200 suggestion-surface' : 'border-border')}>
            {idx === 0 && s.score >= 80 && (
              <div className="flex items-center gap-1 mb-1.5">
                <Badge className="bg-emerald-700 text-white text-[8px] px-1 py-0 h-3.5 gap-0.5"><CheckCircle2 className="h-2 w-2" /> TOP</Badge>
                <span className="text-[8px] text-muted-foreground ml-auto">Press C to confirm</span>
              </div>
            )}
            <div className="flex items-start gap-2">
              <ConfidenceMeter score={s.score} size={44} />
              <div className="min-w-0 flex-1">
                <p className="text-[12px] font-semibold truncate">{s.studentName}</p>
                <p className="text-[10px] text-muted-foreground font-mono">{s.studentCode} · {s.batchName || 'no batch'}</p>
                <p className="text-[10px] text-muted-foreground mt-0.5">Balance: <b className="text-foreground tabular-nums">{inr(s.openBalance)}</b></p>
              </div>
            </div>
            {/* Match reasons — explainable */}
            <div className="mt-1.5 space-y-0.5">
              {s.reasons.slice(0, 3).map((r, i) => (
                <div key={i} className="flex items-start gap-1 text-[10px]">
                  <CheckCircle2 className="h-2.5 w-2.5 text-emerald-600 mt-0.5 shrink-0" />
                  <span className="text-muted-foreground"><b className="text-emerald-700">+{r.weight}</b> {r.detail}</span>
                </div>
              ))}
              {s.conflicts.slice(0, 2).map((c, i) => (
                <div key={`c${i}`} className="flex items-start gap-1 text-[10px]">
                  <XCircle className="h-2.5 w-2.5 text-red-500 mt-0.5 shrink-0" />
                  <span className="text-muted-foreground"><b className="text-red-600">-{c.weight}</b> {c.detail}</span>
                </div>
              ))}
            </div>
            {/* Action */}
            <div className="mt-2 flex gap-1">
              <Button size="sm" className={cn('h-6 text-[10px] flex-1 gap-0.5', idx === 0 && 'bg-emerald-700 hover:bg-emerald-800')} onClick={() => confirm(s.studentId)}>
                <CheckCircle2 className="h-2.5 w-2.5" /> Confirm
              </Button>
              <Button size="sm" variant="outline" className="h-6 text-[10px] px-1.5" aria-label="Reject match" onClick={() => reject()}><XCircle className="h-2.5 w-2.5" /></Button>
            </div>
          </div>
        ))}
        <Button variant="outline" size="sm" className="w-full gap-1 text-[10px] h-6" onClick={() => setSplitOpen(true)}><Split className="h-3 w-3" /> Split payment</Button>
      </div>
      <SplitDialog open={splitOpen} onOpenChange={setSplitOpen} paymentId={paymentId} amount={data.payment.amount} suggestions={data.suggestions} payment={data.payment} onDone={() => { onChanged(); load() }} />
    </div>
  )
}

// ─── Mobile sequential reconciliation ───
function MobileReconciliation({ payments, filters, setFilters, selectedId, onSelect, onChanged, onActionsReady, onMatched }: any) {
  const [step, setStep] = useState<'queue' | 'detail' | 'match'>('queue')

  useEffect(() => {
    if (selectedId && step === 'queue') setStep('detail')
    if (!selectedId) setStep('queue')
  }, [selectedId])

  if (step === 'queue' || !selectedId) {
    return <PaymentQueue payments={payments} filters={filters} setFilters={setFilters} selectedId={selectedId} onSelect={(id) => { onSelect(id); setStep('detail') }} />
  }

  return (
    <div className="space-y-3">
      {/* Step indicator */}
      <div className="flex items-center gap-1.5 text-[10px]">
        <button onClick={() => { onSelect(null); setStep('queue') }} className="text-muted-foreground hover:text-foreground">← Queue</button>
        <span className="text-muted-foreground">/</span>
        <span className={step === 'detail' ? 'font-medium' : 'text-muted-foreground'}>Evidence</span>
        <ChevronRight className="h-2.5 w-2.5 text-muted-foreground" />
        <button onClick={() => setStep('match')} className={step === 'match' ? 'font-medium' : 'text-muted-foreground'}>Match</button>
      </div>

      {step === 'detail' && (
        <div className="h-[calc(100vh-280px)]">
          <PaymentDetailPanel paymentId={selectedId} key={selectedId} onChanged={onChanged} />
          <Button className="w-full mt-3 gap-1.5" onClick={() => setStep('match')}>
            Review matches <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}
      {step === 'match' && (
        <div className="h-[calc(100vh-200px)]">
          <MatchCandidatesPanel paymentId={selectedId} key={selectedId + '-m'} onChanged={onChanged} onActionsReady={onActionsReady} onMatched={() => { onMatched(); setStep('queue') }} />
        </div>
      )}
    </div>
  )
}

// ─── Split dialog (allocation confirmation) ───
function SplitDialog({ open, onOpenChange, paymentId, amount, suggestions, payment, onDone }: any) {
  const [studentId, setStudentId] = useState(suggestions[0]?.studentId || '')
  const [allocations, setAllocations] = useState<{ feeInstanceId: string; amount: number }[]>([])
  const [feeInstances, setFeeInstances] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [instancesLoading, setInstancesLoading] = useState(false)

  // Load the selected student's open fee instances when the dialog opens.
  // If the current student has no open fee instances, auto-advance to the
  // next suggested student who does. Runs only when the dialog opens.
  useEffect(() => {
    if (!open || !suggestions.length) return
    setInstancesLoading(true)
    const tryStudent = async (idx: number): Promise<void> => {
      if (idx >= suggestions.length) {
        setFeeInstances([])
        setAllocations([])
        setInstancesLoading(false)
        return
      }
      const sid = suggestions[idx].studentId
      try {
        const fis = await api<any[]>(`/api/fee-instances?studentId=${sid}`)
        const open = fis.filter((f: any) => f.status !== 'paid' && f.status !== 'waived' && f.status !== 'refunded')
        if (open.length > 0) {
          setStudentId(sid)
          setFeeInstances(open)
          const fi = open[0]
          const outstanding = Math.max(0, fi.amount - fi.paidAmount - fi.discount - fi.scholarship - fi.waiver)
          const proposed = Math.min(amount, outstanding)
          setAllocations([{ feeInstanceId: fi.id, amount: proposed }])
          setInstancesLoading(false)
        } else {
          await tryStudent(idx + 1)
        }
      } catch {
        setFeeInstances([])
        setAllocations([])
        setInstancesLoading(false)
      }
    }
    // Start from the current studentId index, or 0 if not found
    const startIdx = suggestions.findIndex((s: any) => s.studentId === studentId)
    tryStudent(startIdx >= 0 ? startIdx : 0)
  }, [open, amount, suggestions])

  // Reload fee instances when the user manually changes the student via Select
  useEffect(() => {
    if (!open || !studentId) return
    // Skip the initial load — handled by the effect above
    if (suggestions.length > 0 && suggestions[0]?.studentId === studentId && feeInstances.length === 0) return
    setInstancesLoading(true)
    api<any[]>(`/api/fee-instances?studentId=${studentId}`).then(fis => {
      const open = fis.filter((f: any) => f.status !== 'paid' && f.status !== 'waived' && f.status !== 'refunded')
      setFeeInstances(open)
      if (open.length > 0) {
        const fi = open[0]
        const outstanding = Math.max(0, fi.amount - fi.paidAmount - fi.discount - fi.scholarship - fi.waiver)
        const proposed = Math.min(amount, outstanding)
        setAllocations([{ feeInstanceId: fi.id, amount: proposed }])
      } else {
        setAllocations([])
      }
    }).catch(() => setFeeInstances([])).finally(() => setInstancesLoading(false))
  }, [studentId])

  const total = allocations.reduce((s, a) => s + a.amount, 0)
  const remaining = amount - total // positive = unallocated, negative = credit

  // Verification source label
  const verificationSource = (() => {
    if (!payment) return '—'
    if (payment.screenshots?.length > 0) return 'Screenshot verified'
    if (payment.gatewayEventId) return 'Gateway webhook'
    if (payment.bankTransactionId) return 'Bank statement'
    if (payment.type === 'manual') return 'Manual entry'
    return 'Unverified'
  })()
  const paymentRef = payment?.utr || payment?.reference || (paymentId ? `ID ${paymentId.slice(-8)}` : '—')

  const submit = async () => {
    if (allocations.length === 0) { toast.error('Select at least one fee instance'); return }
    if (Math.abs(total - amount) > 1) { toast.error(`Allocations (₹${total}) must equal ₹${amount}`); return }
    setLoading(true)
    try { await api(`/api/payments/${paymentId}/split`, { method: 'POST', body: JSON.stringify({ studentId, allocations }) }); toast.success('Payment allocated'); onOpenChange(false); onDone() }
    catch (e) { toast.error((e as Error).message) } finally { setLoading(false) }
  }

  const selectedStudent = suggestions.find((s: any) => s.studentId === studentId)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg" aria-describedby={undefined}>
        <DialogHeader><DialogTitle className="text-sm flex items-center gap-1.5"><Split className="h-4 w-4" /> Confirm allocation</DialogTitle></DialogHeader>
        {instancesLoading ? (
          <div className="py-8 text-center text-xs text-muted-foreground">Loading fee instances…</div>
        ) : feeInstances.length === 0 ? (
          <div className="py-6 text-center">
            <p className="text-sm font-medium text-amber-700">No open fee instances</p>
            <p className="text-xs text-muted-foreground mt-1">This student has no open fee instances to allocate this payment to. Add a fee instance in Fee Ledger first, or choose a different student.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Payment reference + verification source */}
            <div className="rounded-md border bg-muted/30 p-2.5 space-y-1 text-xs">
              <div className="flex justify-between"><span className="text-muted-foreground">Payment reference</span><span className="font-mono font-medium">{paymentRef}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Payment amount</span><span className="font-medium tabular-nums">{inr(amount)}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Verification source</span><span className="font-medium">{verificationSource}</span></div>
            </div>

            {/* Student selector */}
            <div>
              <Label className="text-xs">Student</Label>
              <Select value={studentId} onValueChange={setStudentId}>
                <SelectTrigger className="h-8 text-sm" aria-label="Select student"><SelectValue /></SelectTrigger>
                <SelectContent>{suggestions.map((s: any) => <SelectItem key={s.studentId} value={s.studentId}>{s.studentName} ({s.studentCode})</SelectItem>)}</SelectContent>
              </Select>
            </div>

            {/* Fee instance rows with current/new outstanding */}
            <div className="space-y-2">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Fee instance</div>
              {feeInstances.map(fi => {
                const alloc = allocations.find(a => a.feeInstanceId === fi.id)
                const currentOutstanding = Math.max(0, fi.amount - fi.paidAmount - fi.discount - fi.scholarship - fi.waiver)
                const newOutstanding = Math.max(0, currentOutstanding - (alloc?.amount || 0))
                return (
                  <div key={fi.id} className="rounded-md border p-2 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <input type="checkbox" checked={!!alloc} aria-label={`Allocate to ${fi.description}`} onChange={(e) => {
                        if (e.target.checked) {
                          const proposed = Math.min(amount - total, currentOutstanding)
                          setAllocations([...allocations, { feeInstanceId: fi.id, amount: Math.max(0, proposed) }])
                        } else {
                          setAllocations(allocations.filter(a => a.feeInstanceId !== fi.id))
                        }
                      }} />
                      <span className="flex-1 truncate text-xs font-medium">{fi.description}</span>
                      {alloc && <Input type="number" className="h-7 w-24 text-xs" aria-label={`Allocation amount for ${fi.description}`} value={alloc.amount} onChange={(e) => setAllocations(allocations.map(a => a.feeInstanceId === fi.id ? { ...a, amount: Number(e.target.value) } : a))} />}
                    </div>
                    <div className="grid grid-cols-3 gap-1 text-[10px] pl-6">
                      <div><span className="text-muted-foreground">Current outstanding:</span> <span className="font-medium tabular-nums">{inr(currentOutstanding)}</span></div>
                      <div><span className="text-muted-foreground">New outstanding:</span> <span className={cn('font-medium tabular-nums', newOutstanding === 0 ? 'text-emerald-700' : 'text-foreground')}>{inr(newOutstanding)}</span></div>
                      <div><span className="text-muted-foreground">Due:</span> <span className="font-medium tabular-nums">{fmtDate(fi.dueDate)}</span></div>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Summary: allocated, remaining/credit */}
            <div className="rounded-md border-t-2 border-muted pt-2 space-y-1 text-xs">
              <div className="flex justify-between font-medium">
                <span>Allocated</span>
                <span className={cn('tabular-nums', remaining !== 0 && 'text-amber-700')}>{inr(total)} / {inr(amount)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">{remaining > 0 ? 'Remaining unallocated' : remaining < 0 ? 'Resulting credit' : 'Remaining unallocated'}</span>
                <span className={cn('font-medium tabular-nums', remaining > 0 ? 'text-amber-700' : remaining < 0 ? 'text-emerald-700' : 'text-muted-foreground')}>
                  {inr(Math.abs(remaining))}
                </span>
              </div>
            </div>
          </div>
        )}
        <DialogFooter>
          <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
          <Button onClick={submit} disabled={loading || instancesLoading || feeInstances.length === 0} className="gap-1.5">
            {loading ? 'Allocating…' : 'Confirm allocation'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ─── Batch confirm ───
function BatchConfirmDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; onDone: () => void }) {
  const [threshold, setThreshold] = useState(95)
  const [preview, setPreview] = useState<any>(null)
  const [loading, setLoading] = useState(false)
  const [processing, setProcessing] = useState(false)

  const loadPreview = useCallback(async () => { setLoading(true); try { setPreview(await api(`/api/payments/batch-confirm?threshold=${threshold}`)) } catch {} finally { setLoading(false) } }, [threshold])
  useEffect(() => { if (open) loadPreview() }, [open, loadPreview])

  const runBatch = async () => {
    setProcessing(true)
    try { const res = await api<{ confirmed: number; skipped?: number }>('/api/payments/batch-confirm', { method: 'POST', body: JSON.stringify({ threshold }) }); toast.success(`Confirmed ${res.confirmed} payments${res.skipped ? ` · ${res.skipped} skipped` : ''}`); onOpenChange(false); onDone() }
    catch (e) { toast.error((e as Error).message) } finally { setProcessing(false) }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg" aria-describedby={undefined}>
        <DialogHeader><DialogTitle className="flex items-center gap-2 text-sm"><Zap className="h-4 w-4 text-emerald-600" /> Batch Auto-Confirm</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="verified-surface rounded-md border p-2.5 text-[10px] text-emerald-700">
            <p className="font-medium flex items-center gap-1"><ShieldCheck className="h-3 w-3" /> Safety</p>
            <ul className="mt-1 space-y-0.5 list-disc list-inside text-emerald-600">
              <li>Only matches ≥ {threshold}% confidence</li>
              <li>Skips conflicts and review flags</li>
              <li>Checks duplicate UTRs</li>
              <li>Every action audit-logged</li>
            </ul>
          </div>
          <div className="space-y-1.5">
            <div className="flex justify-between"><Label className="text-xs">Threshold</Label><Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 font-mono text-[10px]">{threshold}%</Badge></div>
            <input type="range" min={80} max={99} value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} className="w-full h-1.5 bg-muted rounded-lg appearance-none cursor-pointer accent-emerald-600" />
          </div>
          {loading ? <p className="text-xs text-muted-foreground text-center py-3">Analyzing…</p> : preview && (
            <div className="flex justify-between rounded-md border p-2.5">
              <div><p className="text-xs font-medium">Eligible</p><p className="text-[10px] text-muted-foreground">{preview.total} unmatched total</p></div>
              <p className="text-xl font-bold text-emerald-600 tabular-nums">{preview.eligible}</p>
            </div>
          )}
        </div>
        <DialogFooter><DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose><Button onClick={runBatch} disabled={processing || !preview?.eligible} className="gap-1.5 bg-emerald-700 hover:bg-emerald-800"><Zap className="h-3 w-3" /> {processing ? 'Processing…' : `Confirm ${preview?.eligible || 0}`}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ─── Exception inbox ───
function ExceptionInbox({ exceptions, onChanged, onSelectPayment }: { exceptions: any[]; onChanged: () => void; onSelectPayment: (pid: string) => void }) {
  const [filter, setFilter] = useState('all')
  const [selected, setSelected] = useState<string | null>(null)
  const [comment, setComment] = useState('')
  const filtered = exceptions.filter(e => filter === 'all' || e.status === filter || e.severity === filter)
  const selectedEx = exceptions.find(e => e.id === selected)
  const resolve = async (id: string) => { try { await api(`/api/exceptions/${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'resolved' }) }); toast.success('Resolved'); onChanged() } catch (e) { toast.error((e as Error).message) } }
  const addComment = async () => { if (!selected || !comment.trim()) return; try { await api(`/api/exceptions/${selected}/comments`, { method: 'POST', body: JSON.stringify({ body: comment }) }); setComment(''); onChanged() } catch (e) { toast.error((e as Error).message) } }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
      <div className="lg:col-span-5">
        <div className="rounded-lg border bg-card">
          <div className="px-3 py-2 border-b flex justify-between items-center">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider">Exceptions <span className="tabular-nums text-muted-foreground">({filtered.length})</span></h2>
            <Select value={filter} onValueChange={setFilter}><SelectTrigger className="h-6 w-28 text-[10px]" aria-label="Filter exceptions"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All</SelectItem><SelectItem value="open">Open</SelectItem><SelectItem value="critical">Critical</SelectItem><SelectItem value="high">High</SelectItem></SelectContent></Select>
          </div>
          <div className="max-h-[calc(100vh-300px)] overflow-y-auto divide-y">
            {filtered.map(e => (
              <button key={e.id} onClick={() => setSelected(e.id)} className={cn('w-full text-left px-3 py-2', selected === e.id ? 'bg-secondary' : 'hover:bg-muted/40')}>
                <div className="flex justify-between gap-1">
                  <p className="text-xs font-medium capitalize">{e.type.replace(/_/g, ' ')}</p>
                  <StatusBadge status={e.severity} size="sm" />
                </div>
                <p className="text-[10px] text-muted-foreground truncate">{e.suggestedAction}</p>
                <p className="text-[9px] text-muted-foreground mt-0.5">{e.ageHours}h old · {e.payment?.payerName || 'no payment'}</p>
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="lg:col-span-7">
        {selectedEx ? (
          <div className="rounded-lg border bg-card">
            <div className="px-3 py-2 border-b flex justify-between">
              <div><h2 className="text-sm font-medium capitalize">{selectedEx.type.replace(/_/g, ' ')}</h2><p className="text-[10px] text-muted-foreground">Age: {selectedEx.ageHours}h</p></div>
              <div className="flex gap-1">
                {selectedEx.paymentId && <Button size="sm" variant="outline" className="h-6 text-xs" onClick={() => onSelectPayment(selectedEx.paymentId!)}>Open payment</Button>}
                <Button size="sm" className="h-6 text-xs gap-1" onClick={() => resolve(selectedEx.id)}><CheckCircle2 className="h-3 w-3" /> Resolve</Button>
              </div>
            </div>
            <div className="p-3 space-y-2">
              {selectedEx.suggestedAction && <div className="rounded-md border border-amber-200 bg-amber-50/50 p-2 text-xs"><p className="font-semibold text-amber-800 text-[10px] uppercase">Suggested action</p><p>{selectedEx.suggestedAction}</p></div>}
              {selectedEx.payment && <div className="text-xs"><p className="text-muted-foreground">Payment</p><p>{selectedEx.payment.payerName} · {inr(selectedEx.payment.amount)}</p></div>}
              <div>
                <p className="text-[10px] font-semibold uppercase text-muted-foreground mb-1">History ({selectedEx.comments?.length || 0})</p>
                <div className="space-y-1 max-h-32 overflow-y-auto">
                  {(selectedEx.comments || []).map((c: any) => <div key={c.id} className="rounded border p-1.5 text-[10px]"><p className="font-medium">{c.authorName}</p><p className="text-muted-foreground">{c.body}</p></div>)}
                  {!selectedEx.comments?.length && <p className="text-[10px] text-muted-foreground">No comments.</p>}
                </div>
                <div className="flex gap-1 mt-1"><Input placeholder="Add note…" className="text-xs h-7" value={comment} onChange={(e) => setComment(e.target.value)} /><Button size="sm" className="h-7" onClick={addComment}>Add</Button></div>
              </div>
            </div>
          </div>
        ) : <div className="rounded-lg border bg-card h-full flex items-center justify-center"><EmptyState icon={Inbox} title="Select an exception" /></div>}
      </div>
    </div>
  )
}
