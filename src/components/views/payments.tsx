'use client'
import { useEffect, useState, useCallback, useMemo } from 'react'
import { api, inr, fmtDate, fmtDateTime } from '@/lib/api'
import { StatusBadge } from '@/components/shared/status-badge'
import { ConfidencePill } from '@/components/shared/confidence-meter'
import { EmptyState, LoadingState, ErrorState, TableSkeleton } from '@/components/shared/states'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Table, TableHeader, TableBody, TableRow, TableHead, TableCell,
} from '@/components/ui/table'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription,
} from '@/components/ui/sheet'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
  DropdownMenuSeparator, DropdownMenuLabel,
} from '@/components/ui/dropdown-menu'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose,
} from '@/components/ui/dialog'
import {
  Search, RefreshCw, Eye, CreditCard, CheckCircle2, AlertTriangle,
  FileWarning, Image as ImageIcon, Hash, Banknote, Landmark, Smartphone,
  Wallet, ShieldCheck, ChevronDown, Copy, RotateCcw, MessageSquare,
  StickyNote, SlidersHorizontal, X, CheckSquare, Bookmark, Download, Trash2, Plus, Receipt, History,
  Webhook, FileText, Clock,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

// ───────────────────────────── Types ─────────────────────────────

interface PaymentSource { id: string; label: string; type: string }

interface PaymentMatch {
  id: string
  status: string
  student: {
    id: string
    name: string
    studentCode: string
    batch?: { id: string; name: string } | null
    branch?: { id: string; name: string } | null
  }
  allocations?: {
    id: string
    amount: number
    feeInstance: {
      id: string
      description: string
      amount: number
      dueDate: string
      status: string
    }
  }[]
}

interface PaymentException {
  id: string
  type: string
  severity: string
  status: string
  suggestedAction: string | null
}

interface ExtractedField {
  id: string
  field: string
  value: string
  confidence: number
  verified: boolean
}

interface Screenshot {
  id: string
  storagePath: string
  status: string
  extracted?: ExtractedField[]
}

interface Payment {
  id: string
  type: string
  amount: number
  payerName: string | null
  payerPhone: string | null
  utr: string | null
  reference: string | null
  paidAt: string
  receivedAt?: string
  status: string
  notes: string | null
  bankTransactionId?: string | null
  gatewayEventId?: string | null
  source?: PaymentSource | null
  matches?: PaymentMatch[]
  exceptions?: PaymentException[]
  screenshots?: Screenshot[]
}

interface PaymentDetail {
  payment: Payment
  suggestions: unknown[]
}

// ───────────────────────────── View ─────────────────────────────

export function PaymentsView() {
  const [payments, setPayments] = useState<Payment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filters, setFilters] = useState({ status: 'all', source: 'all', search: '', dateFrom: '', dateTo: '', minAmount: '', maxAmount: '' })
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [bulkAction, setBulkAction] = useState<string | null>(null)
  const [bulkNote, setBulkNote] = useState('')
  const [bulkProcessing, setBulkProcessing] = useState(false)
  const [savedFilters, setSavedFilters] = useState<{ name: string; filters: typeof filters }[]>([])
  const [saveFilterOpen, setSaveFilterOpen] = useState(false)
  const [newFilterName, setNewFilterName] = useState('')

  const load = useCallback(() => {
    setLoading(true); setError(null)
    const params = new URLSearchParams()
    params.set('status', filters.status)
    params.set('source', filters.source)
    if (filters.search) params.set('search', filters.search)
    if (filters.dateFrom) params.set('dateFrom', filters.dateFrom)
    if (filters.dateTo) params.set('dateTo', filters.dateTo)
    if (filters.minAmount) params.set('minAmount', filters.minAmount)
    if (filters.maxAmount) params.set('maxAmount', filters.maxAmount)
    api<Payment[]>(`/api/payments?${params.toString()}`)
      .then(setPayments)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [filters])


  useEffect(() => { load() }, [load])

  // Load saved filters from localStorage on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem('fm_saved_payment_filters')
      if (stored) setSavedFilters(JSON.parse(stored))
    } catch { /* noop */ }
  }, [])

  const persistSavedFilters = (next: typeof savedFilters) => {
    setSavedFilters(next)
    try { localStorage.setItem('fm_saved_payment_filters', JSON.stringify(next)) } catch { /* noop */ }
  }

  const saveCurrentFilter = () => {
    if (!newFilterName.trim()) { toast.error('Filter name is required'); return }
    if (savedFilters.some(f => f.name === newFilterName.trim())) { toast.error('A filter with that name already exists'); return }
    persistSavedFilters([...savedFilters, { name: newFilterName.trim(), filters: { ...filters } }])
    toast.success(`Filter "${newFilterName.trim()}" saved`)
    setNewFilterName('')
    setSaveFilterOpen(false)
  }

  const applySavedFilter = (name: string) => {
    const sf = savedFilters.find(f => f.name === name)
    if (sf) {
      setFilters(sf.filters)
      toast.success(`Applied filter "${name}"`)
    }
  }

  const deleteSavedFilter = (name: string) => {
    persistSavedFilters(savedFilters.filter(f => f.name !== name))
    toast.success(`Filter "${name}" deleted`)
  }

  const hasActiveFilters = filters.status !== 'all' || filters.source !== 'all' || filters.search !== '' || !!(filters.dateFrom || filters.dateTo || filters.minAmount || filters.maxAmount)

  const clearAllFilters = () => {
    setFilters({ status: 'all', source: 'all', search: '', dateFrom: '', dateTo: '', minAmount: '', maxAmount: '' })
  }

  const exportSelectedCSV = () => {
    const selected = payments.filter(p => selectedIds.has(p.id))
    if (selected.length === 0) { toast.error('No payments selected'); return }
    const headers = ['Paid At', 'Payer Name', 'Payer Phone', 'Amount', 'Allocated', 'Unallocated', 'Source', 'UTR', 'Reference', 'Status', 'Matched Student', 'Matched Student Code']
    const rows = selected.map(p => {
      const m = p.matches?.find(mm => mm.status === 'confirmed')
      const allocated = (m?.allocations || []).reduce((s, a) => s + (a.amount || 0), 0)
      const unallocated = Math.max(0, p.amount - allocated)
      return [
        fmtDateTime(p.paidAt),
        p.payerName || '',
        p.payerPhone || '',
        String(p.amount),
        String(allocated),
        String(unallocated),
        p.source?.label || p.type,
        p.utr || '',
        p.reference || '',
        p.status,
        m?.student.name || '',
        m?.student.studentCode || '',
      ].map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')
    })
    const csv = [headers.map(h => `"${h}"`).join(','), ...rows].join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `payments-export-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast.success(`Exported ${selected.length} payment${selected.length !== 1 ? 's' : ''} to CSV`)
  }

  const counts = {
    unmatched: payments.filter((p) => p.status === 'unmatched').length,
    matched: payments.filter((p) => p.status === 'matched' || p.status === 'split').length,
    unresolved: payments.filter((p) => p.status === 'unresolved').length,
    duplicate: payments.filter((p) => p.status === 'duplicate').length,
    refund: payments.filter((p) => p.status === 'refund').length,
  }

  const allSelected = payments.length > 0 && selectedIds.size === payments.length
  const someSelected = selectedIds.size > 0 && !allSelected

  const toggleAll = () => {
    if (allSelected) setSelectedIds(new Set())
    else setSelectedIds(new Set(payments.map(p => p.id)))
  }
  const toggleOne = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const hasActiveAdvanced = !!(filters.dateFrom || filters.dateTo || filters.minAmount || filters.maxAmount)

  const clearAdvanced = () => {
    setFilters(f => ({ ...f, dateFrom: '', dateTo: '', minAmount: '', maxAmount: '' }))
  }

  const runBulkAction = async () => {
    if (!bulkAction || selectedIds.size === 0) return
    setBulkProcessing(true)
    try {
      const res = await api<{ ok: boolean; affected: number; errors: string[] }>('/api/payments/bulk', {
        method: 'POST',
        body: JSON.stringify({ action: bulkAction, paymentIds: Array.from(selectedIds), note: bulkNote || undefined }),
      })
      toast.success(`Bulk action complete: ${res.affected} payment${res.affected !== 1 ? 's' : ''} affected`)
      if (res.errors?.length) toast.warning(`${res.errors.length} items skipped (see audit log)`)
      setSelectedIds(new Set())
      setBulkAction(null)
      setBulkNote('')
      load()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBulkProcessing(false)
    }
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Payments</h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            All incoming payments across bank, UPI, gateway and manual entry.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          {/* Saved filters */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
                <Bookmark className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Saved</span>
                {savedFilters.length > 0 && <Badge variant="secondary" className="h-4 px-1 text-[10px] tabular-nums">{savedFilters.length}</Badge>}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">Saved filter presets</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {savedFilters.length === 0 ? (
                <div className="px-2 py-3 text-center text-xs text-muted-foreground">
                  No saved filters yet. Apply filters and save them for quick reuse.
                </div>
              ) : (
                savedFilters.map(sf => (
                  <div key={sf.name} className="flex items-center group">
                    <button
                      onClick={() => applySavedFilter(sf.name)}
                      className="flex-1 text-left px-2 py-1.5 text-xs hover:bg-muted rounded-sm truncate"
                    >
                      {sf.name}
                    </button>
                    <button
                      onClick={() => deleteSavedFilter(sf.name)}
                      className="opacity-0 group-hover:opacity-100 p-1 text-muted-foreground hover:text-red-600 transition-opacity"
                      aria-label={`Delete ${sf.name}`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setSaveFilterOpen(true)} className="gap-2 text-xs" disabled={!hasActiveFilters}>
                <Plus className="h-3.5 w-3.5" /> Save current filters…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {hasActiveFilters && (
            <Button variant="ghost" size="sm" onClick={clearAllFilters} className="h-8 gap-1.5 text-xs">
              <X className="h-3.5 w-3.5" /> Clear
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={load} className="h-8 gap-1.5 text-xs">
            <RefreshCw className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Refresh</span>
          </Button>
        </div>
      </div>

      {/* Filter bar — flat panel */}
      <div className="rounded-lg border bg-card p-3">
        <div className="flex flex-col md:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search payer, UTR, reference…"
              className="h-8 pl-8 text-xs"
              value={filters.search}
              onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
            />
          </div>
          <Select
            value={filters.status}
            onValueChange={(v) => setFilters((f) => ({ ...f, status: v }))}
          >
            <SelectTrigger className="h-8 md:w-[170px] text-xs w-full" aria-label="Filter by status">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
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
          <Select
            value={filters.source}
            onValueChange={(v) => setFilters((f) => ({ ...f, source: v }))}
          >
            <SelectTrigger className="h-8 md:w-[160px] text-xs w-full" aria-label="Filter by source">
              <SelectValue placeholder="Source" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All sources</SelectItem>
              <SelectItem value="bank">Bank</SelectItem>
              <SelectItem value="upi">UPI</SelectItem>
              <SelectItem value="gateway">Gateway</SelectItem>
              <SelectItem value="manual">Manual</SelectItem>
            </SelectContent>
          </Select>
          <Button
            variant={showAdvanced || hasActiveAdvanced ? 'default' : 'outline'}
            size="sm"
            className="h-8 gap-1.5 text-xs"
            onClick={() => setShowAdvanced(s => !s)}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Filters</span>
            {hasActiveAdvanced && <span className="ml-0.5 flex h-1.5 w-1.5 rounded-full bg-primary-foreground" />}
          </Button>
        </div>
        {/* Advanced filters */}
        {showAdvanced && (
          <div className="mt-3 pt-3 border-t grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            <div className="space-y-1">
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Date from</Label>
              <Input type="date" className="h-8 text-xs tabular-nums" value={filters.dateFrom} onChange={(e) => setFilters(f => ({ ...f, dateFrom: e.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Date to</Label>
              <Input type="date" className="h-8 text-xs tabular-nums" value={filters.dateTo} onChange={(e) => setFilters(f => ({ ...f, dateTo: e.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Min amount (₹)</Label>
              <Input type="number" className="h-8 text-xs tabular-nums" placeholder="0" value={filters.minAmount} onChange={(e) => setFilters(f => ({ ...f, minAmount: e.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Max amount (₹)</Label>
              <Input type="number" className="h-8 text-xs tabular-nums" placeholder="100000" value={filters.maxAmount} onChange={(e) => setFilters(f => ({ ...f, maxAmount: e.target.value }))} />
            </div>
            {hasActiveAdvanced && (
              <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
                <Button variant="ghost" size="sm" className="h-7 text-xs gap-1" onClick={clearAdvanced}>
                  <X className="h-3 w-3" /> Clear advanced filters
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* KPI summary chips + bulk action bar */}
      <div className="flex flex-wrap items-center gap-2">
        <StatChip label="Unmatched" value={counts.unmatched} color="amber" />
        <StatChip label="Matched" value={counts.matched} color="emerald" />
        <StatChip label="Unresolved" value={counts.unresolved} color="orange" />
        <StatChip label="Duplicate" value={counts.duplicate} color="purple" />
        <StatChip label="Refund" value={counts.refund} color="pink" />
        <StatChip label="Total" value={payments.length} color="slate" />

        {/* Bulk actions */}
        {selectedIds.size > 0 && (
          <div className="ml-auto flex items-center gap-2 animate-in fade-in duration-150">
            <Badge variant="outline" className="bg-primary/10 text-primary border-primary/30 gap-1 h-6 text-[11px]">
              <CheckSquare className="h-3 w-3" /> <span className="tabular-nums">{selectedIds.size}</span> selected
            </Badge>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" className="h-8 gap-1.5 text-xs">
                  Bulk action <ChevronDown className="h-3.5 w-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">Apply to {selectedIds.size} payment{selectedIds.size !== 1 ? 's' : ''}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setBulkAction('mark_duplicate')} className="gap-2 text-xs text-purple-700">
                  <Copy className="h-3.5 w-3.5" /> Mark as duplicate
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setBulkAction('mark_refund')} className="gap-2 text-xs text-pink-700">
                  <RotateCcw className="h-3.5 w-3.5" /> Mark as refund
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setBulkAction('mark_unresolved')} className="gap-2 text-xs text-orange-700">
                  <AlertTriangle className="h-3.5 w-3.5" /> Mark unresolved
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setBulkAction('add_note')} className="gap-2 text-xs">
                  <StickyNote className="h-3.5 w-3.5" /> Add note
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setBulkAction('send_reminder')} className="gap-2 text-xs text-emerald-700">
                  <MessageSquare className="h-3.5 w-3.5" /> Send WhatsApp reminder
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={exportSelectedCSV} className="gap-2 text-xs">
                  <Download className="h-3.5 w-3.5" /> Export selected as CSV
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={exportSelectedCSV}>
              <Download className="h-3 w-3" /> Export
            </Button>
            <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={() => setSelectedIds(new Set())}>
              Clear
            </Button>
          </div>
        )}
      </div>

      {/* Table / states */}
      {loading && payments.length === 0 ? (
        <div className="rounded-lg border bg-card p-4"><TableSkeleton rows={8} cols={8} /></div>
      ) : error ? (
        <div className="rounded-lg border bg-card p-4"><ErrorState message={error} onRetry={load} /></div>
      ) : payments.length === 0 ? (
        <div className="rounded-lg border bg-card p-4">
          <EmptyState
            icon={CreditCard}
            title="No payments found"
            description="No payments match your filters. Adjust filters or import a bank statement to populate this list."
          />
        </div>
      ) : (
        <div className="rounded-lg border bg-card overflow-hidden">
          <div className="max-h-[calc(100vh-260px)] overflow-auto custom-scroll">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 sticky top-0 z-10 hover:bg-muted/40">
                  <TableHead className="w-[40px] h-9">
                    <Checkbox
                      checked={allSelected ? true : someSelected ? 'indeterminate' : false}
                      onCheckedChange={toggleAll}
                      aria-label="Select all"
                    />
                  </TableHead>
                  <TableHead className="min-w-[150px] text-[10px] uppercase tracking-wider text-muted-foreground h-9">Paid At</TableHead>
                  <TableHead className="min-w-[170px] text-[10px] uppercase tracking-wider text-muted-foreground h-9">Payer</TableHead>
                  <TableHead className="min-w-[110px] text-right text-[10px] uppercase tracking-wider text-muted-foreground h-9">Amount (INR)</TableHead>
                  <TableHead className="min-w-[110px] text-right text-[10px] uppercase tracking-wider text-muted-foreground h-9">Allocated</TableHead>
                  <TableHead className="min-w-[110px] text-right text-[10px] uppercase tracking-wider text-muted-foreground h-9">Unallocated</TableHead>
                  <TableHead className="min-w-[150px] text-[10px] uppercase tracking-wider text-muted-foreground h-9">Source</TableHead>
                  <TableHead className="min-w-[150px] text-[10px] uppercase tracking-wider text-muted-foreground h-9">UTR / Ref</TableHead>
                  <TableHead className="min-w-[120px] text-[10px] uppercase tracking-wider text-muted-foreground h-9">Status</TableHead>
                  <TableHead className="min-w-[180px] text-[10px] uppercase tracking-wider text-muted-foreground h-9">Matched Student</TableHead>
                  <TableHead className="w-[80px] text-right text-[10px] uppercase tracking-wider text-muted-foreground h-9">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.map((p) => {
                  const confirmedMatch = p.matches?.find((m) => m.status === 'confirmed')
                  const allocated = (confirmedMatch?.allocations || []).reduce((s, a) => s + (a.amount || 0), 0)
                  const unallocated = Math.max(0, p.amount - allocated)
                  const isSelected = selectedIds.has(p.id)
                  return (
                    <TableRow
                      key={p.id}
                      data-state={isSelected ? 'selected' : undefined}
                      className={cn(
                        'text-[13px] transition-colors hover:bg-muted/30',
                        isSelected
                          ? 'bg-primary/10 border-l-2 border-primary font-medium'
                          : 'even:bg-muted/20',
                      )}
                    >
                      <TableCell className="py-2">
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => toggleOne(p.id)}
                          aria-label={`Select payment ${p.utr || p.id}`}
                        />
                      </TableCell>
                      <TableCell className="py-2 text-muted-foreground tabular-nums">
                        {fmtDateTime(p.paidAt)}
                      </TableCell>
                      <TableCell className="py-2">
                        <div className="font-medium truncate max-w-[180px]">
                          {p.payerName || 'Unknown payer'}
                        </div>
                        {p.payerPhone && (
                          <div className="text-[11px] text-muted-foreground font-mono tabular-nums">{p.payerPhone}</div>
                        )}
                      </TableCell>
                      <TableCell className="py-2 text-right tabular-nums font-semibold">
                        {inr(p.amount)}
                      </TableCell>
                      <TableCell className="py-2 text-right tabular-nums">
                        {allocated > 0 ? (
                          <span className={allocated >= p.amount ? 'text-emerald-600 font-medium' : 'text-amber-600 font-medium'}>
                            {inr(allocated)}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="py-2 text-right tabular-nums">
                        {unallocated > 0 ? (
                          <span className="text-red-700 font-medium">{inr(unallocated)}</span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="py-2">
                        <div className="flex items-center gap-1.5">
                          <SourceIcon type={p.source?.type || p.type} />
                          <div className="min-w-0">
                            <div className="text-[12px] truncate max-w-[120px]">{p.source?.label || p.type}</div>
                            <VerificationLabel payment={p} />
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="py-2 font-mono text-[11px] text-muted-foreground tabular-nums">
                        <span className="block truncate max-w-[140px]">
                          {p.utr || p.reference || '—'}
                        </span>
                      </TableCell>
                      <TableCell className="py-2"><StatusBadge status={p.status} size="sm" /></TableCell>
                      <TableCell className="py-2">
                        {confirmedMatch ? (
                          <div>
                            <div className="font-medium truncate max-w-[170px]">
                              {confirmedMatch.student.name}
                            </div>
                            <div className="text-[11px] text-muted-foreground font-mono">
                              {confirmedMatch.student.studentCode}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="py-2 text-right">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 gap-1 text-xs"
                          onClick={() => setSelectedId(p.id)}
                        >
                          <Eye className="h-3 w-3" /> View
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {/* Filtered totals summary — sticky footer */}
      {!loading && !error && payments.length > 0 && (
        <PaymentsSummary payments={payments} />
      )}

      {/* Detail sheet */}
      <PaymentDetailSheet paymentId={selectedId} onClose={() => setSelectedId(null)} />

      {/* Bulk action confirmation dialog */}
      <AlertDialog open={!!bulkAction} onOpenChange={(o) => !o && setBulkAction(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {bulkAction === 'mark_duplicate' && `Mark ${selectedIds.size} payment(s) as duplicate?`}
              {bulkAction === 'mark_refund' && `Mark ${selectedIds.size} payment(s) as refund?`}
              {bulkAction === 'mark_unresolved' && `Mark ${selectedIds.size} payment(s) as unresolved?`}
              {bulkAction === 'add_note' && `Add note to ${selectedIds.size} payment(s)?`}
              {bulkAction === 'send_reminder' && `Send WhatsApp reminder for ${selectedIds.size} payment(s)?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {bulkAction === 'mark_duplicate' && 'This will flag each payment as a duplicate and raise critical exceptions for verification. The fee ledger will not be debited.'}
              {bulkAction === 'mark_refund' && 'This will flag each payment for refund verification and raise high-severity exceptions.'}
              {bulkAction === 'mark_unresolved' && 'This will mark each payment as unresolved for further investigation.'}
              {bulkAction === 'add_note' && 'A note will be appended to each selected payment\'s notes field.'}
              {bulkAction === 'send_reminder' && 'A WhatsApp "remaining amount" reminder will be queued for each matched student with granted consent. Students without consent or matched payment will be skipped.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {(bulkAction === 'add_note' || bulkAction === 'mark_unresolved') && (
            <div className="py-2">
              <Label htmlFor="bulk-note" className="text-xs">Note</Label>
              <Input id="bulk-note" className="mt-1 h-8 text-xs" placeholder="Enter a note…" value={bulkNote} onChange={(e) => setBulkNote(e.target.value)} />
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkProcessing}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); runBulkAction() }}
              disabled={bulkProcessing || ((bulkAction === 'add_note') && !bulkNote.trim())}
              className={cn(
                bulkAction === 'mark_duplicate' && 'bg-purple-600 hover:bg-purple-700',
                bulkAction === 'mark_refund' && 'bg-pink-600 hover:bg-pink-700',
                bulkAction === 'mark_unresolved' && 'bg-orange-600 hover:bg-orange-700',
                bulkAction === 'send_reminder' && 'bg-emerald-600 hover:bg-emerald-700',
              )}
            >
              {bulkProcessing ? 'Processing…' : 'Confirm'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Save filter dialog */}
      <Dialog open={saveFilterOpen} onOpenChange={setSaveFilterOpen}>
        <DialogContent className="max-w-sm" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base"><Bookmark className="h-4 w-4" /> Save filter preset</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="filter-name" className="text-xs">Preset name</Label>
              <Input id="filter-name" className="h-8 text-xs" placeholder="e.g. Unmatched UPI this month" value={newFilterName} onChange={(e) => setNewFilterName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') saveCurrentFilter() }} />
            </div>
            <div className="rounded-md bg-muted/50 p-2.5 text-[11px] text-muted-foreground space-y-0.5">
              <p className="font-medium text-foreground">Current filters:</p>
              <p>Status: {filters.status}</p>
              <p>Source: {filters.source}</p>
              {filters.search && <p>Search: "{filters.search}"</p>}
              {filters.dateFrom && <p>From: {filters.dateFrom}</p>}
              {filters.dateTo && <p>To: {filters.dateTo}</p>}
              {filters.minAmount && <p>Min: <span className="tabular-nums">₹{filters.minAmount}</span></p>}
              {filters.maxAmount && <p>Max: <span className="tabular-nums">₹{filters.maxAmount}</span></p>}
            </div>
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline" size="sm" className="h-8 text-xs">Cancel</Button></DialogClose>
            <Button onClick={saveCurrentFilter} disabled={!newFilterName.trim()} size="sm" className="h-8 text-xs">Save preset</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ───────────────────────────── Stat Chip ─────────────────────────────

function StatChip({
  label, value, color,
}: {
  label: string
  value: number
  color: 'amber' | 'emerald' | 'orange' | 'purple' | 'pink' | 'slate'
}) {
  const colors: Record<string, string> = {
    amber: 'border-amber-200 bg-amber-50 text-amber-800',
    emerald: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    orange: 'border-orange-200 bg-orange-50 text-orange-800',
    purple: 'border-purple-200 bg-purple-50 text-purple-800',
    pink: 'border-pink-200 bg-pink-50 text-pink-800',
    slate: 'border-slate-200 bg-slate-50 text-slate-700',
  }
  return (
    <div className={cn('inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs', colors[color])}>
      <span className="text-[10px] uppercase tracking-wide opacity-70">{label}</span>
      <span className="font-semibold tabular-nums">{value}</span>
    </div>
  )
}

function SourceIcon({ type }: { type: string }) {
  const t = type.toLowerCase()
  const cls = 'h-3 w-3 shrink-0'
  if (t === 'bank') return <Landmark className={cls} />
  if (t === 'upi') return <Smartphone className={cls} />
  if (t === 'gateway') return <Wallet className={cls} />
  if (t === 'cash') return <Banknote className={cls} />
  return <Hash className={cls} />
}

/**
 * Verification source label — shows how a payment was verified.
 * Uses icon + tiny text label (no Badge wrapper) per design refinement.
 */
function VerificationLabel({ payment }: { payment: Payment }) {
  let icon: React.ReactNode = null
  let label = '—'
  let tone = 'text-muted-foreground'

  if (payment.screenshots && payment.screenshots.length > 0) {
    icon = <ShieldCheck className="h-3 w-3 text-emerald-600" />
    label = 'Screenshot verified'
    tone = 'text-emerald-700'
  } else if (payment.gatewayEventId) {
    icon = <Webhook className="h-3 w-3 text-emerald-600" />
    label = 'Gateway webhook'
    tone = 'text-emerald-700'
  } else if (payment.bankTransactionId) {
    icon = <FileText className="h-3 w-3 text-emerald-600" />
    label = 'Bank statement'
    tone = 'text-emerald-700'
  } else if (payment.type === 'manual') {
    icon = <ShieldCheck className="h-3 w-3 text-amber-600" />
    label = 'Manual entry'
    tone = 'text-amber-700'
  } else {
    icon = <Clock className="h-3 w-3 text-muted-foreground" />
    label = 'Unverified'
    tone = 'text-muted-foreground'
  }

  return (
    <div className={cn('flex items-center gap-1 text-[10px] leading-tight', tone)}>
      {icon}
      <span className="truncate">{label}</span>
    </div>
  )
}

/**
 * Sticky summary footer — shows the financial totals for the filtered
 * payment set, excluding duplicate-flagged payments from the financial total.
 */
function PaymentsSummary({ payments }: { payments: Payment[] }) {
  const { included, duplicates, totalAmount, totalAllocated, totalUnallocated } = useMemo(() => {
    const duplicates = payments.filter(p => p.status === 'duplicate')
    const included = payments.filter(p => p.status !== 'duplicate')
    let totalAmount = 0
    let totalAllocated = 0
    for (const p of included) {
      totalAmount += p.amount
      const confirmed = p.matches?.find(m => m.status === 'confirmed')
      const alloc = (confirmed?.allocations || []).reduce((s, a) => s + (a.amount || 0), 0)
      totalAllocated += alloc
    }
    return {
      included: included.length,
      duplicates,
      totalAmount,
      totalAllocated,
      totalUnallocated: Math.max(0, totalAmount - totalAllocated),
    }
  }, [payments])

  const dupCount = duplicates.length
  const dupTotal = duplicates.reduce((s, p) => s + p.amount, 0)

  return (
    <div className="sticky bottom-0 z-10 rounded-lg border bg-card/95 backdrop-blur px-4 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 shadow-sm">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs">
        <span className="text-muted-foreground">
          Showing <b className="text-foreground tabular-nums">{included}</b> payment{included === 1 ? '' : 's'}
        </span>
        <span className="text-muted-foreground">·</span>
        <span className="text-muted-foreground">
          Total <b className="text-foreground tabular-nums font-semibold">{inr(totalAmount)}</b>
        </span>
        <span className="text-muted-foreground">·</span>
        <span className="text-muted-foreground">
          Allocated <b className="text-emerald-700 tabular-nums font-medium">{inr(totalAllocated)}</b>
        </span>
        <span className="text-muted-foreground">·</span>
        <span className="text-muted-foreground">
          Unallocated <b className="text-red-700 tabular-nums font-medium">{inr(totalUnallocated)}</b>
        </span>
      </div>
      {dupCount > 0 && (
        <div className="text-[11px] text-purple-700 flex items-center gap-1.5">
          <Copy className="h-3 w-3" />
          excludes <span className="tabular-nums font-medium">{dupCount}</span> duplicate reference{dupCount === 1 ? '' : 's'} of <span className="tabular-nums font-medium">{inr(dupTotal)}</span>
        </div>
      )}
    </div>
  )
}

// ───────────────────────────── Detail Sheet ─────────────────────────────

function PaymentDetailSheet({
  paymentId, onClose,
}: {
  paymentId: string | null
  onClose: () => void
}) {
  const [data, setData] = useState<PaymentDetail | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!paymentId) { setData(null); setError(null); return }
    setLoading(true); setError(null); setData(null)
    api<PaymentDetail>(`/api/payments/${paymentId}`)
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [paymentId])

  return (
    <Sheet open={!!paymentId} onOpenChange={(o) => { if (!o) onClose() }}>
      <SheetContent side="right" className="w-full sm:max-w-lg gap-0 flex flex-col p-0" aria-describedby={undefined}>
        <SheetHeader className="p-4 border-b shrink-0">
          <div className="flex items-center justify-between gap-2">
            <SheetTitle className="text-base flex items-center gap-2">
              <CreditCard className="h-4 w-4" /> Payment Detail
            </SheetTitle>
            {data?.payment && (data.payment.status === 'matched' || data.payment.status === 'split') && (
              <Button
                variant="outline"
                size="sm"
                className="h-7 gap-1.5 text-xs"
                onClick={() => window.open(`/api/receipts/${data.payment.id}`, '_blank')}
              >
                <Receipt className="h-3 w-3" /> Receipt
              </Button>
            )}
          </div>
          <SheetDescription className="text-xs">
            Full record — verify against bank statement before confirming matches.
          </SheetDescription>
        </SheetHeader>
        <div className="flex-1 min-h-0 overflow-y-auto custom-scroll" tabIndex={0}>
          {!paymentId ? null : loading ? (
            <div className="p-4"><LoadingState rows={6} /></div>
          ) : error ? (
            <div className="p-4"><ErrorState message={error} /></div>
          ) : !data ? null : (
            <PaymentDetailContent data={data} />
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}

function PaymentDetailContent({ data }: { data: PaymentDetail }) {
  const { payment: p } = data
  const confirmedMatch = p.matches?.find((m) => m.status === 'confirmed')
  const allocations = confirmedMatch?.allocations || []
  const screenshot = p.screenshots?.[0]

  return (
    <div className="divide-y">
      {/* Header summary */}
      <section className="px-4 py-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-semibold truncate">{p.payerName || 'Unknown payer'}</p>
            <p className="text-[11px] text-muted-foreground tabular-nums mt-0.5">{fmtDateTime(p.paidAt)}</p>
          </div>
          <StatusBadge status={p.status} size="sm" />
        </div>
        <p className="text-2xl font-semibold tabular-nums mt-2">{inr(p.amount)}</p>
      </section>

      {/* Payment Record */}
      <Section icon={Hash} title="Payment Record">
        <div className="space-y-px">
          <DetailRow label="Source" value={p.source?.label || p.type} />
          <DetailRow label="Type" value={<span className="capitalize">{p.type}</span>} />
          <DetailRow label="UTR" value={p.utr || '—'} mono />
          <DetailRow label="Reference" value={p.reference || '—'} mono />
          <DetailRow label="Payer phone" value={p.payerPhone || '—'} mono />
          <DetailRow label="Paid at" value={fmtDateTime(p.paidAt)} />
          {p.receivedAt && <DetailRow label="Received at" value={fmtDate(p.receivedAt)} />}
        </div>
      </Section>

      {/* Screenshot & extracted fields */}
      {screenshot && (
        <Section icon={ImageIcon} title="Screenshot & Extracted Fields">
          {screenshot.storagePath && (
            <div className="rounded-md border overflow-hidden bg-muted/30 mb-2">
              <img
                src={screenshot.storagePath}
                alt="Payment screenshot"
                className="w-full h-auto max-h-56 object-contain"
              />
              <p className="text-[10px] text-amber-700 bg-amber-50/60 p-1.5 border-t flex items-center gap-1">
                <AlertTriangle className="h-3 w-3 shrink-0" />
                Screenshot is evidence, not confirmation. Verify against bank records.
              </p>
            </div>
          )}
          {screenshot.extracted && screenshot.extracted.length > 0 ? (
            <div className="space-y-1.5">
              {screenshot.extracted.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between gap-2 rounded-md border p-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="text-muted-foreground capitalize">{f.field}</p>
                    <p className="font-medium truncate font-mono">{f.value}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <ConfidencePill score={Math.round(f.confidence * 100)} />
                    {f.verified ? (
                      <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <FileWarning className="h-3 w-3 text-amber-500" />
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-muted-foreground">No fields extracted yet.</p>
          )}
        </Section>
      )}

      {/* Fee allocations */}
      {allocations.length > 0 && (
        <Section icon={ShieldCheck} title="Fee Allocations">
          <div className="space-y-1.5">
            {allocations.map((a) => (
              <div key={a.id} className="rounded-md border p-2 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium truncate">{a.feeInstance.description}</p>
                  <span className="font-semibold tabular-nums">{inr(a.amount)}</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-muted-foreground">
                  <span className="tabular-nums">Due {fmtDate(a.feeInstance.dueDate)} · {inr(a.feeInstance.amount)}</span>
                  <StatusBadge status={a.feeInstance.status} size="sm" />
                </div>
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* Matched student */}
      {confirmedMatch && (
        <Section icon={CheckCircle2} title="Matched Student">
          <div className="rounded-md border p-2.5 text-sm space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{confirmedMatch.student.name}</span>
              <code className="text-[11px] text-muted-foreground font-mono">{confirmedMatch.student.studentCode}</code>
            </div>
            {confirmedMatch.student.batch && (
              <p className="text-[11px] text-muted-foreground">Batch: {confirmedMatch.student.batch.name}</p>
            )}
            {confirmedMatch.student.branch && (
              <p className="text-[11px] text-muted-foreground">Branch: {confirmedMatch.student.branch.name}</p>
            )}
          </div>
        </Section>
      )}

      {/* Exceptions */}
      {p.exceptions && p.exceptions.length > 0 && (
        <Section icon={FileWarning} title="Exceptions">
          <div className="space-y-1.5">
            {p.exceptions.map((ex) => (
              <div key={ex.id} className="rounded-md border border-amber-200 bg-amber-50/50 p-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium capitalize">{ex.type.replace(/_/g, ' ')}</span>
                  <StatusBadge status={ex.severity} size="sm" />
                </div>
                {ex.suggestedAction && (
                  <p className="text-muted-foreground mt-1">{ex.suggestedAction}</p>
                )}
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* Notes */}
      {p.notes && (
        <Section icon={FileWarning} title="Notes">
          <p className="text-xs rounded-md bg-muted p-2.5 whitespace-pre-wrap">{p.notes}</p>
        </Section>
      )}

      {/* Status Timeline */}
      <Section icon={History} title="Status Timeline">
        <PaymentTimelineSimple paymentId={p.id} />
      </Section>
    </div>
  )
}

// ───────────────────────── Payment Timeline ─────────────────────────

interface TimelineEvent {
  id: string
  timestamp: string
  type: string
  title: string
  description: string
  actor?: string
  severity?: string
}

function PaymentTimelineSimple({ paymentId }: { paymentId: string }) {
  const [events, setEvents] = useState<TimelineEvent[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    setLoading(true)
    fetch(`/api/payments/${paymentId}/timeline`, { credentials: 'same-origin' })
      .then(r => r.ok ? r.json() : Promise.reject())
      .then(d => { if (active && d.events) setEvents(d.events) })
      .catch(() => {})
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [paymentId])

  if (loading) return <div className="space-y-1.5">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-8 rounded bg-muted animate-pulse" />)}</div>
  if (events.length === 0) return <p className="text-[11px] text-muted-foreground">No events recorded.</p>

  const getSevColor = (sev?: string) => {
    switch (sev) {
      case 'success': return 'bg-emerald-500'
      case 'warning': return 'bg-amber-500'
      case 'error': return 'bg-red-500'
      default: return 'bg-blue-500'
    }
  }

  return (
    <div className="relative border-l-2 border-muted ml-2 pl-4 space-y-2.5 max-h-60 overflow-y-auto pr-1 custom-scroll" tabIndex={0}>
      {events.map(e => (
        <div key={e.id} className="relative">
          <div className={`absolute -left-[21px] top-1 h-3 w-3 rounded-full ring-2 ring-background ${getSevColor(e.severity)}`} />
          <div className="rounded-md border p-2 text-xs hover:bg-muted/30 transition-colors">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{e.title}</span>
              <span className="text-[10px] text-muted-foreground tabular-nums">{new Date(e.timestamp).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
            </div>
            {e.description && <p className="text-muted-foreground mt-0.5 truncate">{e.description}</p>}
            {e.actor && <p className="text-[10px] text-muted-foreground mt-0.5">by {e.actor}</p>}
          </div>
        </div>
      ))}
    </div>
  )
}

function Section({
  icon: Icon, title, children,
}: {
  icon: React.ComponentType<{ className?: string }>
  title: string
  children: React.ReactNode
}) {
  return (
    <section className="px-4 py-3">
      <h4 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-1.5">
        <Icon className="h-3.5 w-3.5" /> {title}
      </h4>
      {children}
    </section>
  )
}

function DetailRow({
  label, value, mono,
}: {
  label: string
  value: React.ReactNode
  mono?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-2 py-1 text-[13px]">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={cn('font-medium text-right truncate tabular-nums', mono && 'font-mono text-[11px]')}>{value}</span>
    </div>
  )
}
