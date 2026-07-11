'use client'
import { useEffect, useState, useCallback, useRef } from 'react'
import { api, inr, fmtDate, fmtDateTime, type ViewKey } from '@/lib/api'
import { StatusBadge } from '@/components/shared/status-badge'
import { ConfidenceMeter, ConfidencePill } from '@/components/shared/confidence-meter'
import { EmptyState, LoadingState, ErrorState } from '@/components/shared/states'
// Card components replaced with flat panels — import removed
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger, DialogClose } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog'
import { toast } from 'sonner'
import {
  Search, Filter, GitCompareArrows, CheckCircle2, XCircle, Split, Copy, RotateCcw,
  HelpCircle, StickyNote, AlertTriangle, Inbox, Clock, Image as ImageIcon,
  ShieldCheck, FileWarning, ChevronRight, RefreshCw, Keyboard, Zap,
} from 'lucide-react'
import { cn } from '@/lib/utils'

interface Payment {
  id: string; type: string; amount: number; payerName: string | null; payerPhone: string | null
  utr: string | null; reference: string | null; paidAt: string; status: string; notes: string | null
  source?: { id: string; label: string; type: string } | null
  matches?: { id: string; status: string; student: { id: string; name: string; studentCode: string } }[]
  exceptions?: { id: string; type: string; severity: string; status: string; suggestedAction: string | null }[]
  screenshots?: { id: string; storagePath: string; status: string; extracted: { field: string; value: string; confidence: number; verified: boolean }[] }[]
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
      if (!selectedId && p.length) setSelectedId(p[0].id)
    }).catch(e => setError(e.message)).finally(() => setLoading(false))
  }, [filters, selectedId])

  useEffect(() => { load() }, [load])

  // Keyboard shortcuts: J/K navigate, ? help
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (tab !== 'queue') return
      const target = e.target as HTMLElement
      const isTyping = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable || target.getAttribute('role') === 'combobox'
      if (isTyping) return
      if (e.key === 'j' || e.key === 'J' || e.key === 'ArrowDown') {
        e.preventDefault()
        const idx = payments.findIndex(p => p.id === selectedId)
        const next = payments[idx + 1]
        if (next) setSelectedId(next.id)
      } else if (e.key === 'k' || e.key === 'K' || e.key === 'ArrowUp') {
        e.preventDefault()
        const idx = payments.findIndex(p => p.id === selectedId)
        const prev = payments[idx - 1]
        if (prev) setSelectedId(prev.id)
      } else if (e.key === '?') {
        e.preventDefault()
        setShortcutsOpen(o => !o)
      } else if (e.key === 'c' || e.key === 'C') {
        e.preventDefault()
        matchActionsRef.current?.confirmTop()
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault()
        matchActionsRef.current?.rejectAll()
      } else if (e.key === 's' || e.key === 'S') {
        e.preventDefault()
        matchActionsRef.current?.openSplit()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [payments, selectedId, tab])

  // Auto-advance to next unmatched payment after a match is confirmed
  const advanceToNext = useCallback(() => {
    const idx = payments.findIndex(p => p.id === selectedId)
    // Find next payment that is not matched (unmatched/unresolved)
    for (let i = idx + 1; i < payments.length; i++) {
      if (payments[i].status !== 'matched' && payments[i].status !== 'split' && payments[i].status !== 'duplicate' && payments[i].status !== 'refund') {
        setSelectedId(payments[i].id)
        return
      }
    }
    // If no next unmatched, try from the start
    for (let i = 0; i < idx; i++) {
      if (payments[i].status !== 'matched' && payments[i].status !== 'split' && payments[i].status !== 'duplicate' && payments[i].status !== 'refund') {
        setSelectedId(payments[i].id)
        return
      }
    }
    // No more unmatched payments — reload to refresh statuses
    load()
  }, [payments, selectedId, load])

  if (loading && payments.length === 0) return <LoadingState rows={6} />
  if (error) return <ErrorState message={error} onRetry={load} />

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Reconciliation</h1>
          <p className="text-xs text-muted-foreground mt-0.5">Match incoming payments to students — every change is audit-logged</p>
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="sm" onClick={() => setBatchOpen(true)} className="gap-1.5 text-xs h-8 text-emerald-700 border-emerald-200 hover:bg-emerald-50">
            <Zap className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Batch</span>
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setShortcutsOpen(true)} className="gap-1 text-xs h-8">
            <Keyboard className="h-3.5 w-3.5" />
            <kbd className="rounded bg-muted px-1 text-[10px] font-mono">?</kbd>
          </Button>
          <Button variant="outline" size="sm" onClick={load} className="gap-1.5 text-xs h-8"><RefreshCw className="h-3.5 w-3.5" /> Refresh</Button>
        </div>
      </div>

      {/* Keyboard shortcuts hint bar */}
      <div className="hidden md:flex items-center gap-3 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1"><kbd className="rounded border bg-muted/50 px-1.5 py-0.5 text-[10px] font-mono">J</kbd> next</span>
        <span className="flex items-center gap-1"><kbd className="rounded border bg-muted/50 px-1.5 py-0.5 text-[10px] font-mono">K</kbd> prev</span>
        <span className="flex items-center gap-1"><kbd className="rounded border bg-muted/50 px-1.5 py-0.5 text-[10px] font-mono text-emerald-600">C</kbd> confirm</span>
        <span className="flex items-center gap-1"><kbd className="rounded border bg-muted/50 px-1.5 py-0.5 text-[10px] font-mono text-red-600">R</kbd> reject</span>
        <span className="flex items-center gap-1"><kbd className="rounded border bg-muted/50 px-1.5 py-0.5 text-[10px] font-mono text-blue-600">S</kbd> split</span>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as any)}>
        <TabsList className="h-8">
          <TabsTrigger value="queue" className="text-xs gap-1.5 h-7"><GitCompareArrows className="h-3.5 w-3.5" /> Payment Queue <span className="tabular-nums">({payments.length})</span></TabsTrigger>
          <TabsTrigger value="exceptions" className="text-xs gap-1.5 h-7"><Inbox className="h-3.5 w-3.5" /> Exceptions <span className="tabular-nums">({exceptions.filter(e => e.status !== 'closed' && e.status !== 'resolved').length})</span></TabsTrigger>
        </TabsList>

        <TabsContent value="queue" className="mt-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* LEFT: payment queue */}
            <div className="lg:col-span-4 xl:col-span-3">
              <PaymentQueue payments={payments} filters={filters} setFilters={setFilters} selectedId={selectedId} onSelect={setSelectedId} />
            </div>
            {/* CENTRE: payment detail */}
            <div className="lg:col-span-5 xl:col-span-6">
              {selectedId ? <PaymentDetailPanel paymentId={selectedId} key={selectedId} onChanged={load} /> : (
                <div className="rounded-lg border bg-card h-[calc(100vh-220px)] flex items-center justify-center"><EmptyState icon={GitCompareArrows} title="Select a payment" description="Choose a payment from the left to review details and suggested matches." /></div>
              )}
            </div>
            {/* RIGHT: match candidates */}
            <div className="lg:col-span-3">
              {selectedId ? <MatchCandidatesPanel paymentId={selectedId} key={selectedId + '-m'} onChanged={load} onActionsReady={(actions) => { matchActionsRef.current = actions }} onMatched={advanceToNext} /> : (
                <div className="rounded-lg border bg-card h-[calc(100vh-220px)] flex items-center justify-center"><p className="text-xs text-muted-foreground text-center px-4">Match candidates appear here.</p></div>
              )}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="exceptions" className="mt-4">
          <ExceptionInbox exceptions={exceptions} onChanged={load} onSelectPayment={(pid) => { setSelectedId(pid); setTab('queue') }} />
        </TabsContent>
      </Tabs>

      {/* Keyboard shortcuts dialog */}
      <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base"><Keyboard className="h-4 w-4" /> Keyboard Shortcuts</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase mb-2">Navigation</p>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-sm"><span>Next payment</span><kbd className="rounded border bg-muted px-2 py-0.5 text-xs font-mono">J</kbd></div>
                <div className="flex items-center justify-between text-sm"><span>Previous payment</span><kbd className="rounded border bg-muted px-2 py-0.5 text-xs font-mono">K</kbd></div>
                <div className="flex items-center justify-between text-sm"><span>Next payment (arrow)</span><kbd className="rounded border bg-muted px-2 py-0.5 text-xs font-mono">↓</kbd></div>
                <div className="flex items-center justify-between text-sm"><span>Previous payment (arrow)</span><kbd className="rounded border bg-muted px-2 py-0.5 text-xs font-mono">↑</kbd></div>
              </div>
            </div>
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase mb-2">Match Actions</p>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-sm"><span className="text-emerald-700">Confirm top match</span><kbd className="rounded border bg-emerald-50 text-emerald-700 px-2 py-0.5 text-xs font-mono">C</kbd></div>
                <div className="flex items-center justify-between text-sm"><span className="text-red-700">Reject suggestions</span><kbd className="rounded border bg-red-50 text-red-700 px-2 py-0.5 text-xs font-mono">R</kbd></div>
                <div className="flex items-center justify-between text-sm"><span className="text-blue-700">Open split dialog</span><kbd className="rounded border bg-blue-50 text-blue-700 px-2 py-0.5 text-xs font-mono">S</kbd></div>
              </div>
            </div>
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase mb-2">Help</p>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-sm"><span>Toggle this dialog</span><kbd className="rounded border bg-muted px-2 py-0.5 text-xs font-mono">?</kbd></div>
              </div>
            </div>
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase mb-2">Global</p>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-sm"><span>Command palette</span><kbd className="rounded border bg-muted px-2 py-0.5 text-xs font-mono">⌘K</kbd></div>
                <div className="flex items-center justify-between text-sm"><span>Navigate to view</span><span className="text-xs text-muted-foreground">G + key</span></div>
              </div>
            </div>
          </div>
          <p className="text-[11px] text-muted-foreground pt-2 border-t">Shortcuts are disabled when typing in input fields.</p>
        </DialogContent>
      </Dialog>

      {/* Batch confirm dialog */}
      <BatchConfirmDialog open={batchOpen} onOpenChange={setBatchOpen} onDone={load} />
    </div>
  )
}

// ───────────────────────── Batch Confirm Dialog ─────────────────────────

function BatchConfirmDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; onDone: () => void }) {
  const [threshold, setThreshold] = useState(95)
  const [preview, setPreview] = useState<{ threshold: number; eligible: number; total: number; candidates: { paymentId: string; payerName: string | null; amount: number; studentName: string; score: number }[] } | null>(null)
  const [loading, setLoading] = useState(false)
  const [processing, setProcessing] = useState(false)

  const loadPreview = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api<{ threshold: number; eligible: number; total: number; candidates: { paymentId: string; payerName: string | null; amount: number; studentName: string; score: number }[] }>(`/api/payments/batch-confirm?threshold=${threshold}`)
      setPreview(res)
    } catch { /* noop */ } finally { setLoading(false) }
  }, [threshold])

  useEffect(() => {
    if (open) loadPreview()
  }, [open, loadPreview])

  const runBatch = async () => {
    setProcessing(true)
    try {
      const res = await api<{ ok: boolean; confirmed: number; skipped: number; total: number; threshold: number }>('/api/payments/batch-confirm', {
        method: 'POST',
        body: JSON.stringify({ threshold }),
      })
      toast.success(`Batch confirm complete: ${res.confirmed} payment${res.confirmed !== 1 ? 's' : ''} matched${res.skipped > 0 ? ` · ${res.skipped} skipped` : ''}`)
      onOpenChange(false)
      onDone()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setProcessing(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base"><Zap className="h-4 w-4 text-emerald-600" /> Batch Auto-Confirm</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 p-3 text-xs text-emerald-800 dark:text-emerald-300">
            <p className="font-medium flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5" /> Safety guarantees</p>
            <ul className="mt-1.5 space-y-0.5 list-disc list-inside text-emerald-700 dark:text-emerald-400">
              <li>Only matches with confidence ≥ threshold are confirmed</li>
              <li>Skips payments with conflicting evidence or review flags</li>
              <li>Checks for duplicate UTRs before confirming</li>
              <li>Every confirmation is audit-logged as <code className="font-mono">payment.batch_confirm</code></li>
            </ul>
          </div>

          {/* Threshold slider */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-medium">Confidence threshold</Label>
              <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 font-mono">{threshold}%</Badge>
            </div>
            <input
              type="range"
              min={80}
              max={99}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="w-full h-2 bg-muted rounded-lg appearance-none cursor-pointer accent-emerald-600"
            />
            <div className="flex justify-between text-[10px] text-muted-foreground">
              <span>80% (more matches)</span>
              <span>99% (safer)</span>
            </div>
          </div>

          {/* Preview */}
          {loading ? (
            <div className="rounded-lg border p-4 text-center text-sm text-muted-foreground">Analyzing unmatched payments…</div>
          ) : preview ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between rounded-lg border p-3">
                <div>
                  <p className="text-sm font-medium">Eligible for auto-confirm</p>
                  <p className="text-xs text-muted-foreground">{preview.total} unmatched payments total</p>
                </div>
                <p className="text-2xl font-bold text-emerald-600 tabular-nums">{preview.eligible}</p>
              </div>
              {preview.candidates.length > 0 && (
                <div className="max-h-40 overflow-y-auto rounded-lg border divide-y">
                  {preview.candidates.map(c => (
                    <div key={c.paymentId} className="flex items-center justify-between p-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-medium truncate">{c.payerName || 'Unknown'}</p>
                        <p className="text-muted-foreground">→ {c.studentName}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-muted-foreground">{inr(c.amount)}</span>
                        <ConfidencePill score={c.score} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </div>
        <DialogFooter>
          <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
          <Button onClick={runBatch} disabled={processing || !preview?.eligible} className="gap-2 bg-emerald-600 hover:bg-emerald-700">
            <Zap className="h-3.5 w-3.5" /> {processing ? 'Processing…' : `Confirm ${preview?.eligible || 0} matches`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ───────────────────────── LEFT: Payment Queue ─────────────────────────

function PaymentQueue({ payments, filters, setFilters, selectedId, onSelect }: {
  payments: Payment[]
  filters: { status: string; source: string; search: string }
  setFilters: (f: any) => void
  selectedId: string | null
  onSelect: (id: string) => void
}) {
  return (
    <div className="rounded-lg border bg-card h-[calc(100vh-220px)] flex flex-col overflow-hidden">
      <div className="p-3 border-b space-y-2">
        <div className="relative">
          <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            placeholder="Search payer, UTR…"
            className="h-8 pl-8 text-xs"
            value={filters.search}
            onChange={(e) => setFilters({ ...filters, search: e.target.value })}
          />
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <Select value={filters.status} onValueChange={(v) => setFilters({ ...filters, status: v })}>
            <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All status</SelectItem>
              <SelectItem value="unmatched">Unmatched</SelectItem>
              <SelectItem value="matched">Matched</SelectItem>
              <SelectItem value="split">Split</SelectItem>
              <SelectItem value="unresolved">Unresolved</SelectItem>
              <SelectItem value="duplicate">Duplicate</SelectItem>
              <SelectItem value="refund">Refund</SelectItem>
            </SelectContent>
          </Select>
          <Select value={filters.source} onValueChange={(v) => setFilters({ ...filters, source: v })}>
            <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Source" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All sources</SelectItem>
              <SelectItem value="bank">Bank</SelectItem>
              <SelectItem value="upi">UPI</SelectItem>
              <SelectItem value="gateway">Gateway</SelectItem>
              <SelectItem value="manual">Manual</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">
        {payments.length === 0 ? (
          <EmptyState icon={Filter} title="No payments" description="No payments match these filters." />
        ) : (
          <div className="divide-y">
            {payments.map(p => (
              <button
                key={p.id}
                onClick={() => onSelect(p.id)}
                className={cn(
                  'w-full text-left px-3 py-2.5 transition-colors',
                  selectedId === p.id ? 'bg-secondary' : 'hover:bg-muted/40'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium truncate">{p.payerName || 'Unknown payer'}</p>
                    <p className="text-[11px] text-muted-foreground truncate tabular-nums">{inr(p.amount)} · {fmtDate(p.paidAt)}</p>
                    {p.matches?.[0]?.student && (
                      <p className="text-[10px] text-emerald-700 truncate mt-0.5">→ {p.matches[0].student.name} <span className="font-mono">({p.matches[0].student.studentCode})</span></p>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <StatusBadge status={p.status} size="sm" />
                    {p.exceptions?.length ? <span className="inline-flex items-center gap-0.5 text-[10px] text-red-600"><AlertTriangle className="h-2.5 w-2.5" />{p.exceptions.length}</span> : null}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ───────────────────────── CENTRE: Payment Detail ─────────────────────────

function PaymentDetailPanel({ paymentId, onChanged }: { paymentId: string; onChanged: () => void }) {
  const [data, setData] = useState<PaymentDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState('')

  const load = () => {
    setLoading(true); setError(null)
    api<PaymentDetail>(`/api/payments/${paymentId}`)
      .then(setData).catch(e => setError(e.message)).finally(() => setLoading(false))
  }
  useEffect(load, [paymentId])

  if (loading) return <div className="rounded-lg border bg-card p-4"><LoadingState rows={4} /></div>
  if (error) return <div className="rounded-lg border bg-card p-4"><ErrorState message={error} onRetry={load} /></div>
  if (!data) return null

  const { payment: p } = data
  const screenshot = p.screenshots?.[0]

  const act = async (action: string, body?: any) => {
    try {
      await api(`/api/payments/${paymentId}/action`, { method: 'POST', body: JSON.stringify({ action, ...body }) })
      toast.success(`Action "${action}" recorded`)
      onChanged(); load()
    } catch (e) { toast.error((e as Error).message) }
  }

  const addNote = async () => {
    if (!note.trim()) return
    await act('note', { note })
    setNote('')
  }

  const undoMatch = async () => {
    try {
      await api(`/api/payments/${paymentId}/undo-match`, { method: 'POST' })
      toast.success('Match undone — payment reverted to unmatched')
      onChanged(); load()
    } catch (e) { toast.error((e as Error).message) }
  }

  // Check if the match was recent (within 5 min) for undo
  const recentMatch = p.matches?.find(m => m.status === 'confirmed' && m.confirmedAt && (Date.now() - new Date(m.confirmedAt).getTime()) < 5 * 60 * 1000)

  return (
    <div className="rounded-lg border bg-card h-[calc(100vh-220px)] flex flex-col overflow-hidden">
      <div className="px-4 py-3 border-b">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm font-medium flex items-center gap-2">
              {p.payerName || 'Unknown payer'}
              <StatusBadge status={p.status} size="sm" />
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5 tabular-nums">
              {inr(p.amount)} · {p.type} · {fmtDateTime(p.paidAt)}
              {p.source && <> · {p.source.label}</>}
            </p>
          </div>
          {recentMatch && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" size="sm" className="gap-1.5 text-xs h-7 text-amber-700 border-amber-200 hover:bg-amber-50 shrink-0">
                  <RotateCcw className="h-3 w-3" /> Undo
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Undo this match?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This will reverse the fee allocation, delete the match, and reset the payment to unmatched. Exceptions will be reopened. Only available within 5 minutes of confirmation.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={(e) => { e.preventDefault(); undoMatch() }} className="bg-amber-600 hover:bg-amber-700">
                    Undo match
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-hidden">
        <ScrollArea className="h-full">
          <div className="p-4 space-y-4">
            {/* Extracted / source fields */}
            <div>
              <h4 className="text-xs font-semibold uppercase text-muted-foreground mb-2 flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5" /> Payment Record</h4>
              {/* Source-of-truth classification */}
              <div className="mb-2 flex items-center gap-1.5">
                {p.type === 'gateway' && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                    <CheckCircle2 className="h-2.5 w-2.5" /> Gateway verified
                  </span>
                )}
                {p.type === 'bank' && p.bankTransactions?.length > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                    <CheckCircle2 className="h-2.5 w-2.5" /> Bank-import verified
                  </span>
                )}
                {p.type === 'bank' && (!p.bankTransactions || p.bankTransactions.length === 0) && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700">
                    <Clock className="h-2.5 w-2.5" /> Bank import pending
                  </span>
                )}
                {p.type === 'manual' && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700">
                    <ShieldCheck className="h-2.5 w-2.5" /> Manually verified
                  </span>
                )}
                {p.screenshots?.length > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                    <ImageIcon className="h-2.5 w-2.5" /> Screenshot only
                  </span>
                )}
                {!p.utr && p.type !== 'gateway' && p.type !== 'manual' && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-medium text-red-700">
                    <AlertTriangle className="h-2.5 w-2.5" /> Unverified
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <Field label="UTR / Reference" value={p.utr || p.reference || '—'} mono />
                <Field label="Payer phone" value={p.payerPhone || '—'} mono />
                <Field label="Source" value={p.source?.label || p.type} />
                <Field label="Received" value={fmtDateTime(p.paidAt)} />
              </div>
            </div>

            {/* Bank transaction row */}
            {p.bankTransactions && p.bankTransactions.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold uppercase text-muted-foreground mb-2 flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Bank Statement Match</h4>
                <div className="rounded-md border border-emerald-200 bg-emerald-50/50 p-2.5 text-xs space-y-1">
                  {p.bankTransactions.map(bt => (
                    <div key={bt.id} className="flex justify-between">
                      <span>₹{bt.amount} · {bt.payerName} · {fmtDate(bt.date)}</span>
                      <Badge variant="outline" className="bg-emerald-100 text-emerald-800 border-emerald-200 text-[10px]">reconciled</Badge>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Exceptions on this payment */}
            {p.exceptions && p.exceptions.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold uppercase text-muted-foreground mb-2 flex items-center gap-1.5"><FileWarning className="h-3.5 w-3.5 text-amber-600" /> Exceptions</h4>
                <div className="space-y-1.5">
                  {p.exceptions.map(ex => (
                    <div key={ex.id} className="rounded-md border border-amber-200 bg-amber-50/50 p-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium capitalize">{ex.type.replace(/_/g, ' ')}</span>
                        <StatusBadge status={ex.severity} />
                      </div>
                      {ex.suggestedAction && <p className="text-muted-foreground mt-1">{ex.suggestedAction}</p>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Screenshot + extracted fields */}
            {screenshot && (
              <div>
                <h4 className="text-xs font-semibold uppercase text-muted-foreground mb-2 flex items-center gap-1.5"><ImageIcon className="h-3.5 w-3.5" /> Screenshot &amp; Extracted Fields</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="rounded-md border overflow-hidden bg-muted/30">
                    { }
                    <img src={screenshot.storagePath} alt="Payment screenshot" className="w-full h-auto max-h-48 object-contain" />
                    <p className="text-[10px] text-muted-foreground p-1.5 border-t bg-amber-50/50">
                      <AlertTriangle className="h-3 w-3 inline mr-1 text-amber-600" />
                      Screenshot is evidence — not confirmation. Verify against bank records.
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    {screenshot.extracted.map(f => (
                      <div key={f.field} className="flex items-center justify-between gap-2 rounded border p-1.5 text-xs">
                        <div className="min-w-0">
                          <p className="text-muted-foreground capitalize">{f.field}</p>
                          <p className="font-medium truncate">{f.value}</p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <ConfidencePill score={Math.round(f.confidence * 100)} />
                          {f.verified ? <CheckCircle2 className="h-3 w-3 text-emerald-600" /> : <Clock className="h-3 w-3 text-amber-500" />}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Notes */}
            {p.notes && (
              <div>
                <h4 className="text-xs font-semibold uppercase text-muted-foreground mb-2">Notes</h4>
                <p className="text-sm rounded-md bg-muted p-2.5 whitespace-pre-wrap">{p.notes}</p>
              </div>
            )}

            {/* Actions */}
            <div>
              <h4 className="text-xs font-semibold uppercase text-muted-foreground mb-2">Actions</h4>
              <div className="grid grid-cols-2 gap-1.5">
                <Button variant="outline" size="sm" className="gap-1.5 justify-start" onClick={() => act('request_info', { note: 'Requested UTR/details from payer' })}><HelpCircle className="h-3.5 w-3.5" /> Request info</Button>
                <Button variant="outline" size="sm" className="gap-1.5 justify-start" onClick={() => act('unresolved', { note: 'Left unresolved pending info' })}><Clock className="h-3.5 w-3.5" /> Leave unresolved</Button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="outline" size="sm" className="gap-1.5 justify-start text-purple-700"><Copy className="h-3.5 w-3.5" /> Mark duplicate</Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader><AlertDialogTitle>Mark as duplicate?</AlertDialogTitle><AlertDialogDescription>This will flag the payment as a duplicate and raise a critical exception. The fee ledger will not be debited.</AlertDialogDescription></AlertDialogHeader>
                    <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => act('duplicate')}>Mark duplicate</AlertDialogAction></AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="outline" size="sm" className="gap-1.5 justify-start text-pink-700"><RotateCcw className="h-3.5 w-3.5" /> Mark refund</Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader><AlertDialogTitle>Mark as refund?</AlertDialogTitle><AlertDialogDescription>This flags the payment as a possible refund and raises an exception for verification with the bank.</AlertDialogDescription></AlertDialogHeader>
                    <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => act('refund')}>Mark refund</AlertDialogAction></AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
              <div className="mt-2 flex gap-1.5">
                <Textarea placeholder="Add a note…" className="text-xs min-h-[36px]" value={note} onChange={(e) => setNote(e.target.value)} />
                <Button variant="outline" size="sm" onClick={addNote} className="gap-1.5 shrink-0"><StickyNote className="h-3.5 w-3.5" /> Add</Button>
              </div>
            </div>
          </div>
        </ScrollArea>
      </div>
    </div>
  )
}

function Field({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn('font-medium', mono && 'font-mono text-xs')}>{value}</p>
    </div>
  )
}

// ───────────────────────── RIGHT: Match Candidates ─────────────────────────

function MatchCandidatesPanel({ paymentId, onChanged, onActionsReady, onMatched }: { paymentId: string; onChanged: () => void; onActionsReady?: (actions: { confirmTop: () => void; rejectAll: () => void; openSplit: () => void }) => void; onMatched?: () => void }) {
  const [data, setData] = useState<PaymentDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [splitOpen, setSplitOpen] = useState(false)

  const load = () => {
    setLoading(true)
    api<PaymentDetail>(`/api/payments/${paymentId}`)
      .then(setData).catch(() => {}).finally(() => setLoading(false))
  }
  useEffect(load, [paymentId])

  const confirm = async (studentId: string) => {
    try {
      await api(`/api/payments/${paymentId}/match`, { method: 'POST', body: JSON.stringify({ studentId }) })
      toast.success('Payment matched to student', { description: 'Auto-advancing to next payment…', duration: 2000 })
      onChanged()
      // Auto-advance to next payment after a brief delay
      if (onMatched) {
        setTimeout(() => onMatched(), 600)
      } else {
        load()
      }
    } catch (e) { toast.error((e as Error).message) }
  }
  const reject = async (studentId: string) => {
    try {
      await api(`/api/payments/${paymentId}/action`, { method: 'POST', body: JSON.stringify({ action: 'reject_match' }) })
      toast.success('Suggestions rejected')
      load()
    } catch (e) { toast.error((e as Error).message) }
  }

  // Expose actions for keyboard shortcuts (must be before early returns)
  useEffect(() => {
    if (!data || data.suggestions.length === 0) return
    const top = data.suggestions[0]
    onActionsReady?.({
      confirmTop: () => confirm(top.studentId),
      rejectAll: () => reject(top.studentId),
      openSplit: () => setSplitOpen(true),
    })
    return () => onActionsReady?.({ confirmTop: () => {}, rejectAll: () => {}, openSplit: () => {} })
  }, [data])

  if (loading) return <div className="rounded-lg border bg-card p-4"><LoadingState rows={3} /></div>
  if (!data || data.suggestions.length === 0) return (
    <div className="rounded-lg border bg-card h-[calc(100vh-220px)] flex items-center justify-center"><EmptyState icon={HelpCircle} title="No match candidates" description="No students match this payment. Use Request info or mark unresolved." /></div>
  )

  return (
    <div className="rounded-lg border bg-card h-[calc(100vh-220px)] flex flex-col overflow-hidden">
      <div className="px-3 py-2.5 border-b">
        <h2 className="text-sm font-medium">Suggested Matches</h2>
        <p className="text-[10px] text-muted-foreground mt-0.5">AI suggests; humans confirm. Scores are explainable.</p>
      </div>
      <div className="flex-1 min-h-0 overflow-hidden">
        <ScrollArea className="h-full">
          <div className="p-3 space-y-2">
            {data.suggestions.map((s, idx) => (
              <div key={s.studentId} className={cn(
                'rounded-lg border p-3 transition-all hover:shadow-sm',
                idx === 0 && s.score >= 80 ? 'border-emerald-300 bg-emerald-50/40 ring-1 ring-emerald-200' :
                s.score >= 80 ? 'border-emerald-200 bg-emerald-50/30' :
                s.score >= 60 ? 'border-amber-200 bg-amber-50/30' : 'border-muted'
              )}>
                {idx === 0 && (
                  <div className="flex items-center gap-1 mb-2">
                    <Badge className="bg-emerald-600 text-white text-[9px] px-1.5 py-0 h-4 gap-0.5">
                      <CheckCircle2 className="h-2.5 w-2.5" /> TOP MATCH
                    </Badge>
                    <span className="text-[10px] text-muted-foreground ml-auto">Press C to confirm</span>
                  </div>
                )}
                <div className="flex items-start gap-3">
                  <ConfidenceMeter score={s.score} size={52} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <p className="font-semibold text-sm truncate">{s.studentName}</p>
                      <ConfidencePill score={s.score} />
                    </div>
                    <p className="text-xs text-muted-foreground">{s.studentCode} · {s.batchName || 'no batch'}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Balance: <b className="text-foreground">{inr(s.openBalance)}</b></p>
                  </div>
                </div>

                {/* Reasons */}
                <div className="mt-2 space-y-0.5">
                  {s.reasons.slice(0, 3).map((r, i) => (
                    <div key={i} className="flex items-start gap-1.5 text-[11px]">
                      <CheckCircle2 className="h-3 w-3 text-emerald-600 mt-0.5 shrink-0" />
                      <span className="text-muted-foreground"><b className="text-emerald-700">+{r.weight}</b> {r.detail}</span>
                    </div>
                  ))}
                  {s.conflicts.slice(0, 2).map((c, i) => (
                    <div key={`c${i}`} className="flex items-start gap-1.5 text-[11px]">
                      <XCircle className="h-3 w-3 text-red-500 mt-0.5 shrink-0" />
                      <span className="text-muted-foreground"><b className="text-red-600">-{c.weight}</b> {c.detail}</span>
                    </div>
                  ))}
                </div>

                {/* Actions */}
                <div className="mt-2.5 flex gap-1.5">
                  <Button
                    size="sm"
                    className={cn('h-8 text-xs flex-1 gap-1 font-medium', idx === 0 ? 'bg-emerald-600 hover:bg-emerald-700' : '')}
                    onClick={() => confirm(s.studentId)}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Confirm
                  </Button>
                  <Button size="sm" variant="outline" className="h-8 text-xs px-2" onClick={() => reject(s.studentId)} title="Reject (R)">
                    <XCircle className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}

            <Button variant="outline" size="sm" className="w-full gap-1.5 mt-2" onClick={() => setSplitOpen(true)}>
              <Split className="h-3.5 w-3.5" /> Split payment across fees
            </Button>
          </div>
        </ScrollArea>
      </div>
      <SplitDialog open={splitOpen} onOpenChange={setSplitOpen} paymentId={paymentId} amount={data.payment.amount} suggestions={data.suggestions} onDone={() => { onChanged(); load() }} />
    </div>
  )
}

function SplitDialog({ open, onOpenChange, paymentId, amount, suggestions, onDone }: {
  open: boolean; onOpenChange: (o: boolean) => void; paymentId: string; amount: number; suggestions: Suggestion[]; onDone: () => void
}) {
  const [studentId, setStudentId] = useState(suggestions[0]?.studentId || '')
  const [allocations, setAllocations] = useState<{ feeInstanceId: string; amount: number }[]>([])
  const [feeInstances, setFeeInstances] = useState<any[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (studentId) {
      api<any>(`/api/fee-instances?studentId=${studentId}`).then(fis => {
        setFeeInstances(fis.filter((f: any) => f.status !== 'paid' && f.status !== 'waived' && f.status !== 'refunded'))
        setAllocations(fis.filter((f: any) => f.status !== 'paid').slice(0, 2).map((f: any) => ({ feeInstanceId: f.id, amount: Math.round(amount / 2) })))
      })
    }
  }, [studentId, amount])

  const total = allocations.reduce((s, a) => s + a.amount, 0)
  const submit = async () => {
    if (Math.abs(total - amount) > 1) { toast.error(`Allocations (₹${total}) must equal payment (₹${amount})`); return }
    setLoading(true)
    try {
      await api(`/api/payments/${paymentId}/split`, { method: 'POST', body: JSON.stringify({ studentId, allocations }) })
      toast.success('Payment split across fee instances')
      onOpenChange(false); onDone()
    } catch (e) { toast.error((e as Error).message) } finally { setLoading(false) }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Split payment</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div>
            <Label className="text-xs">Student</Label>
            <Select value={studentId} onValueChange={setStudentId}>
              <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                {suggestions.map(s => <SelectItem key={s.studentId} value={s.studentId}>{s.studentName} ({s.studentCode})</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="text-xs text-muted-foreground">Payment amount: <b className="text-foreground">{inr(amount)}</b></div>
          <div className="space-y-2">
            {feeInstances.map(fi => {
              const alloc = allocations.find(a => a.feeInstanceId === fi.id)
              return (
                <div key={fi.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={!!alloc} onChange={(e) => {
                    if (e.target.checked) setAllocations([...allocations, { feeInstanceId: fi.id, amount: 0 }])
                    else setAllocations(allocations.filter(a => a.feeInstanceId !== fi.id))
                  }} />
                  <span className="flex-1 truncate">{fi.description} <span className="text-xs text-muted-foreground">(due {inr(fi.amount - fi.paidAmount - fi.discount - fi.scholarship - fi.waiver)})</span></span>
                  {alloc && <Input type="number" className="h-7 w-24 text-xs" value={alloc.amount} onChange={(e) => setAllocations(allocations.map(a => a.feeInstanceId === fi.id ? { ...a, amount: Number(e.target.value) } : a))} />}
                </div>
              )
            })}
          </div>
          <div className="flex justify-between text-sm font-medium border-t pt-2">
            <span>Allocated</span>
            <span className={cn(total !== amount && 'text-red-600')}>{inr(total)} / {inr(amount)}</span>
          </div>
        </div>
        <DialogFooter>
          <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
          <Button onClick={submit} disabled={loading}>Confirm split</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ───────────────────────── Exception Inbox ─────────────────────────

function ExceptionInbox({ exceptions, onChanged, onSelectPayment }: { exceptions: any[]; onChanged: () => void; onSelectPayment: (pid: string) => void }) {
  const [filter, setFilter] = useState('all')
  const [selected, setSelected] = useState<string | null>(null)
  const [comment, setComment] = useState('')

  const filtered = exceptions.filter(e => filter === 'all' || e.status === filter || e.severity === filter)
  const selectedEx = exceptions.find(e => e.id === selected)

  const resolve = async (id: string) => {
    try {
      await api(`/api/exceptions/${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'resolved' }) })
      toast.success('Exception resolved')
      onChanged()
    } catch (e) { toast.error((e as Error).message) }
  }
  const addComment = async () => {
    if (!selected || !comment.trim()) return
    try {
      await api(`/api/exceptions/${selected}/comments`, { method: 'POST', body: JSON.stringify({ body: comment }) })
      setComment(''); onChanged()
    } catch (e) { toast.error((e as Error).message) }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="lg:col-span-5">
        <div className="rounded-lg border bg-card">
          <div className="px-4 py-3 border-b">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium">Exceptions <span className="tabular-nums">({filtered.length})</span></h2>
              <Select value={filter} onValueChange={setFilter}>
                <SelectTrigger className="h-7 w-36 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
                  <SelectItem value="open">Open</SelectItem>
                  <SelectItem value="in_progress">In progress</SelectItem>
                  <SelectItem value="resolved">Resolved</SelectItem>
                  <SelectItem value="critical">Critical</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="">
            <ScrollArea className="max-h-[calc(100vh-300px)]">
              {filtered.length === 0 ? <EmptyState icon={Inbox} title="No exceptions" description="All clear." /> : (
                <div className="divide-y">
                  {filtered.map(e => (
                    <button key={e.id} onClick={() => setSelected(e.id)} className={cn('w-full text-left p-3 hover:bg-muted/50', selected === e.id && 'bg-muted')}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium capitalize">{e.type.replace(/_/g, ' ')}</p>
                          <p className="text-xs text-muted-foreground truncate">{e.suggestedAction || '—'}</p>
                          <p className="text-[11px] text-muted-foreground mt-0.5">{e.ageHours}h old · {e.payment?.payerName || 'no payment'}</p>
                        </div>
                        <div className="flex flex-col items-end gap-1">
                          <StatusBadge status={e.severity} />
                          <StatusBadge status={e.status} />
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </ScrollArea>
          </div>
        </div>
      </div>

      <div className="lg:col-span-7">
        {selectedEx ? (
          <div className="rounded-lg border bg-card">
            <div className="px-4 py-3 border-b">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-medium capitalize">{selectedEx.type.replace(/_/g, ' ')}</h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Severity: <StatusBadge status={selectedEx.severity} /> · Age: {selectedEx.ageHours}h · Status: <StatusBadge status={selectedEx.status} />
                  </p>
                </div>
                <div className="flex gap-1.5">
                  {selectedEx.paymentId && <Button size="sm" variant="outline" onClick={() => onSelectPayment(selectedEx.paymentId!)}>Open payment <ChevronRight className="h-3 w-3" /></Button>}
                  <Button size="sm" onClick={() => resolve(selectedEx.id)} className="gap-1.5"><CheckCircle2 className="h-3.5 w-3.5" /> Resolve</Button>
                </div>
              </div>
            </div>
            <div className="p-4 space-y-3">
              {selectedEx.suggestedAction && (
                <div className="rounded-md border border-amber-200 bg-amber-50/50 p-3 text-sm">
                  <p className="text-xs font-semibold text-amber-800 uppercase mb-1">Suggested action</p>
                  <p>{selectedEx.suggestedAction}</p>
                </div>
              )}
              {selectedEx.payment && (
                <div>
                  <p className="text-xs font-semibold uppercase text-muted-foreground mb-1.5">Related payment</p>
                  <div className="rounded-md border p-2.5 text-sm">
                    {selectedEx.payment.payerName} · {inr(selectedEx.payment.amount)} · {selectedEx.payment.utr || 'no UTR'}
                    {selectedEx.payment.matches?.[0]?.student && <span className="text-emerald-700"> → {selectedEx.payment.matches[0].student.name}</span>}
                  </div>
                </div>
              )}
              {selectedEx.screenshot && (
                <div>
                  <p className="text-xs font-semibold uppercase text-muted-foreground mb-1.5">Screenshot extracted fields</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {selectedEx.screenshot.extracted.map((f: any) => (
                      <div key={f.field} className="rounded border p-1.5 text-xs">
                        <p className="text-muted-foreground capitalize">{f.field}</p>
                        <p className="font-medium truncate">{f.value}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <p className="text-xs font-semibold uppercase text-muted-foreground mb-1.5">Resolution history ({selectedEx.comments?.length || 0})</p>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {(selectedEx.comments || []).map((c: any) => (
                    <div key={c.id} className="rounded border p-2 text-xs">
                      <p className="font-medium">{c.authorName} · {fmtDateTime(c.createdAt)}</p>
                      <p className="text-muted-foreground mt-0.5">{c.body}</p>
                    </div>
                  ))}
                  {(selectedEx.comments?.length || 0) === 0 && <p className="text-xs text-muted-foreground">No comments yet.</p>}
                </div>
                <div className="mt-2 flex gap-1.5">
                  <Input placeholder="Add resolution note…" className="text-xs h-8" value={comment} onChange={(e) => setComment(e.target.value)} />
                  <Button size="sm" onClick={addComment}>Add</Button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-lg border bg-card h-full flex items-center justify-center"><EmptyState icon={Inbox} title="Select an exception" description="Choose an exception from the left to view details and resolve it." /></div>
        )}
      </div>
    </div>
  )
}
