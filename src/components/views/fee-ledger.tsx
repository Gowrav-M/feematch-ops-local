'use client'
import { useEffect, useState, useMemo, useCallback } from 'react'
import { api, inr, fmtDate } from '@/lib/api'
import { KpiCard } from '@/components/shared/kpi-card'
import { StatusBadge } from '@/components/shared/status-badge'
import { EmptyState, ErrorState, CardSkeleton, TableSkeleton } from '@/components/shared/states'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose, DialogDescription } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuLabel,
} from '@/components/ui/dropdown-menu'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip'
import { toast } from 'sonner'
import {
  Wallet, CheckCircle2, Clock, CircleSlash, BookPlus, MoreVertical, Ban, RotateCcw,
  TrendingUp, RefreshCw, Search, Receipt, FileText, CalendarClock, Loader2, ArrowRight, X,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { computeLedgerRow, computeOpeningBalances, closingBalanceLabel } from '@/lib/ledger'

interface FeePlan {
  id: string; name: string; frequency: string; amount: number; active: boolean; createdAt: string
}

interface FeeInstance {
  id: string
  description: string
  amount: number
  paidAmount: number
  discount: number
  scholarship: number
  waiver: number
  lateFee: number
  refundAmount: number
  dueDate: string
  status: string
  createdAt: string
  updatedAt: string
  student: { id: string; name: string; studentCode: string }
  feePlan?: { id: string; name: string } | null
  batch?: { id: string; name: string } | null
}

interface Student {
  id: string; name: string; studentCode: string
}

const STATUS_OPTIONS = [
  { value: 'all', label: 'All status' },
  { value: 'due', label: 'Due' },
  { value: 'partial', label: 'Partial' },
  { value: 'paid', label: 'Paid' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'waived', label: 'Waived' },
  { value: 'refunded', label: 'Refunded' },
]

const FREQUENCIES = [
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'one_time', label: 'One-time' },
  { value: 'instalment', label: 'Instalment' },
]

type ActionKind = 'waiver' | 'refund' | 'late_fee'

const TH = 'text-[10px] uppercase tracking-wider text-muted-foreground font-medium'

export function FeeLedgerView() {
  const [tab, setTab] = useState<'instances' | 'plans'>('instances')
  const [instances, setInstances] = useState<FeeInstance[]>([])
  const [plans, setPlans] = useState<FeePlan[]>([])
  const [students, setStudents] = useState<Student[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState('all')
  const [search, setSearch] = useState('')

  const [planDialogOpen, setPlanDialogOpen] = useState(false)
  const [instanceDialogOpen, setInstanceDialogOpen] = useState(false)
  const [actionDialog, setActionDialog] = useState<{ instance: FeeInstance; action: ActionKind } | null>(null)

  const load = useCallback(() => {
    setLoading(true); setError(null)
    Promise.all([
      api<FeeInstance[]>(`/api/fee-instances?status=${statusFilter}`),
      api<FeePlan[]>('/api/fee-plans'),
      api<Student[]>('/api/students').catch(() => [] as Student[]),
    ]).then(([fi, fp, st]) => {
      setInstances(fi); setPlans(fp); setStudents(st)
    }).catch(e => setError(e.message)).finally(() => setLoading(false))
  }, [statusFilter])

  useEffect(() => { load() }, [load])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return instances
    return instances.filter(fi =>
      (fi.student?.name || '').toLowerCase().includes(q) ||
      (fi.student?.studentCode || '').toLowerCase().includes(q)
    )
  }, [instances, search])

  const kpis = useMemo(() => {
    // "Outstanding" = remaining amount the student still owes (positive only).
    // This is NOT "total due" — total due is the gross charge sum.
    const outstandingOf = (fi: FeeInstance) => Math.max(0, fi.amount - fi.paidAmount - fi.discount - fi.scholarship - fi.waiver + fi.refundAmount)
    const outstandingBalance = instances.reduce((s, fi) => s + outstandingOf(fi), 0)
    // Total charges = sum of gross fee amounts (before discounts/waivers).
    const totalCharges = instances.reduce((s, fi) => s + fi.amount, 0)
    // Total collected = sum of allocations (paid amounts).
    const totalCollected = instances.reduce((s, fi) => s + fi.paidAmount, 0)
    // Total discounts + waivers (reductions to the charge).
    const totalDiscountsWaivers = instances.reduce((s, fi) => s + fi.discount + fi.scholarship + fi.waiver, 0)
    // Total refunds (money returned).
    const totalRefunds = instances.reduce((s, fi) => s + fi.refundAmount, 0)
    // Student credit balance = sum of overpayments across instances.
    const studentCredit = instances.reduce((s, fi) => {
      const net = fi.amount - fi.discount - fi.scholarship - fi.waiver
      return s + Math.max(0, fi.paidAmount - net)
    }, 0)
    const overdue = instances.filter(fi => fi.status === 'overdue').reduce((s, fi) => s + outstandingOf(fi), 0)
    return {
      outstandingBalance,
      totalCharges,
      totalCollected,
      totalDiscountsWaivers,
      totalRefunds,
      studentCredit,
      overdue,
    }
  }, [instances])

  if (loading && instances.length === 0 && plans.length === 0) return (
    <div className="space-y-6">
      <div>
        <div className="h-6 w-32 rounded bg-muted/60 animate-pulse mb-1.5" />
        <div className="h-3.5 w-64 rounded bg-muted/40 animate-pulse" />
      </div>
      <CardSkeleton count={4} />
      <div className="rounded-lg border bg-card p-4">
        <div className="h-9 w-full rounded bg-muted/40 animate-pulse mb-4" />
        <TableSkeleton rows={6} cols={7} />
      </div>
    </div>
  )
  if (error) return <ErrorState message={error} onRetry={load} />

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Fee Ledger</h1>
          <p className="text-xs text-muted-foreground mt-0.5">Fee plans, instances, discounts, waivers, refunds.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={load} className="h-8 text-xs gap-1.5">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </Button>
          <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5" onClick={() => setPlanDialogOpen(true)}>
            <FileText className="h-3.5 w-3.5" /> New Fee Plan
          </Button>
          <Button size="sm" className="h-8 text-xs gap-1.5" onClick={() => setInstanceDialogOpen(true)}>
            <BookPlus className="h-3.5 w-3.5" /> Add Fee Instance
          </Button>
        </div>
      </div>

      {/* KPIs — clear distinction between charges, collected, outstanding, credit */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Total Charges" value={inr(kpis.totalCharges)} icon={Wallet} accent="default" hint={`${instances.length} instances`} />
        <KpiCard label="Total Collected" value={inr(kpis.totalCollected)} icon={CheckCircle2} accent="emerald" />
        <KpiCard label="Outstanding Balance" value={inr(kpis.outstandingBalance)} icon={Clock} accent="red" hint={`${instances.filter(fi => fi.status === 'overdue').length} overdue · ₹${kpis.overdue.toLocaleString('en-IN')} overdue`} />
        <KpiCard label="Student Credit" value={inr(kpis.studentCredit)} icon={CircleSlash} accent="emerald" hint="Overpayments held as credit" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Discounts & Waivers" value={inr(kpis.totalDiscountsWaivers)} icon={CircleSlash} accent="amber" />
        <KpiCard label="Refunds" value={inr(kpis.totalRefunds)} icon={RotateCcw} accent="default" />
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as 'instances' | 'plans')}>
        <TabsList className="h-8 p-0.5 bg-muted/50">
          <TabsTrigger value="instances" className="text-xs gap-1.5 h-7 px-3 data-[state=active]:shadow-none">
            <Receipt className="h-3.5 w-3.5" /> Fee Instances
            <span className="tabular-nums text-muted-foreground">{instances.length}</span>
          </TabsTrigger>
          <TabsTrigger value="plans" className="text-xs gap-1.5 h-7 px-3 data-[state=active]:shadow-none">
            <FileText className="h-3.5 w-3.5" /> Fee Plans
            <span className="tabular-nums text-muted-foreground">{plans.length}</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="instances" className="mt-3">
          <InstancesTab
            instances={filtered}
            statusFilter={statusFilter}
            setStatusFilter={setStatusFilter}
            search={search}
            setSearch={setSearch}
            onAction={(instance, action) => setActionDialog({ instance, action })}
          />
        </TabsContent>

        <TabsContent value="plans" className="mt-3">
          <PlansTab plans={plans} />
        </TabsContent>
      </Tabs>

      {/* Dialogs */}
      <NewPlanDialog open={planDialogOpen} onOpenChange={setPlanDialogOpen} onDone={load} />
      <AddInstanceDialog open={instanceDialogOpen} onOpenChange={setInstanceDialogOpen} students={students} plans={plans} onDone={load} />
      <ActionDialog state={actionDialog} onOpenChange={(o) => !o && setActionDialog(null)} onDone={load} />
    </div>
  )
}

// ───────────────────────── Fee Instances tab ─────────────────────────

function InstancesTab({ instances, statusFilter, setStatusFilter, search, setSearch, onAction }: {
  instances: FeeInstance[]
  statusFilter: string
  setStatusFilter: (v: string) => void
  search: string
  setSearch: (v: string) => void
  onAction: (instance: FeeInstance, action: ActionKind) => void
}) {
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [showDateFilter, setShowDateFilter] = useState(false)

  // Apply date-range filter client-side on dueDate
  const dateFiltered = useMemo(() => {
    if (!dateFrom && !dateTo) return instances
    return instances.filter(fi => {
      const due = new Date(fi.dueDate).getTime()
      if (dateFrom && due < new Date(dateFrom).getTime()) return false
      if (dateTo) {
        const end = new Date(dateTo)
        end.setHours(23, 59, 59, 999)
        if (due > end.getTime()) return false
      }
      return true
    })
  }, [instances, dateFrom, dateTo])

  const hasDateFilter = !!(dateFrom || dateTo)

  // Compute per-instance opening balance (chained per student, chronologically)
  // and ledger rows using the shared, tested formula from src/lib/ledger.ts.
  // opening[N] = closing[N-1] for the same student. The closing balance
  // INCLUDES the opening balance (the previous bug ignored it).
  const ledger = useMemo(() => {
    const openingMap = computeOpeningBalances(instances.map(fi => ({
      id: fi.id,
      studentId: fi.student?.id || '_unknown',
      amount: fi.amount,
      discount: fi.discount,
      scholarship: fi.scholarship,
      waiver: fi.waiver,
      paidAmount: fi.paidAmount,
      refundAmount: fi.refundAmount,
      dueDate: fi.dueDate,
    })))

    const rows = dateFiltered.map(fi => {
      const opening = openingMap.get(fi.id) ?? 0
      const row = computeLedgerRow({
        amount: fi.amount,
        discount: fi.discount,
        scholarship: fi.scholarship,
        waiver: fi.waiver,
        paidAmount: fi.paidAmount,
        refundAmount: fi.refundAmount,
        opening,
      })
      return { fi, ...row }
    })

    const totals = rows.reduce((acc, r) => {
      acc.opening += r.opening
      acc.charge += r.charge
      acc.discount += r.discount
      acc.waiver += r.waiver
      acc.allocation += r.allocation
      acc.credit += r.credit
      acc.refund += r.refund
      acc.closing += r.closing
      return acc
    }, { opening: 0, charge: 0, discount: 0, waiver: 0, allocation: 0, credit: 0, refund: 0, closing: 0 })

    return { rows, totals }
  }, [instances, dateFiltered])

  // Money cell — em-dash for zero, colored otherwise
  const Money = (value: number, tone: 'default' | 'positive' | 'negative' | 'muted' = 'default') => {
    if (value === 0) return <span className="text-muted-foreground">—</span>
    const cls = {
      default: '',
      positive: 'text-emerald-700 font-medium',
      negative: 'text-red-700 font-medium',
      muted: 'text-muted-foreground',
    }[tone]
    return <span className={cn('tabular-nums', cls)}>{inr(value)}</span>
  }

  return (
    <div className="rounded-lg border bg-card">
      {/* Filter bar */}
      <div className="px-4 py-3 border-b">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search by student name or code…"
              className="h-8 pl-8 text-xs"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-8 w-full sm:w-40 text-xs" aria-label="Status"><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              {STATUS_OPTIONS.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button
            variant={showDateFilter || hasDateFilter ? 'default' : 'outline'}
            size="sm"
            className="h-8 text-xs gap-1.5"
            onClick={() => setShowDateFilter(s => !s)}
          >
            <CalendarClock className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Due date</span>
            {hasDateFilter && <span className="ml-0.5 flex h-1.5 w-1.5 rounded-full bg-primary-foreground" />}
          </Button>
        </div>
        {showDateFilter && (
          <div className="mt-3 pt-3 border-t grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
            <div className="space-y-1">
              <Label className="text-[11px] text-muted-foreground">Due from</Label>
              <Input type="date" className="h-8 text-xs" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] text-muted-foreground">Due to</Label>
              <Input type="date" className="h-8 text-xs" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            </div>
            {hasDateFilter && (
              <Button variant="ghost" size="sm" className="h-8 text-xs gap-1" onClick={() => { setDateFrom(''); setDateTo('') }}>
                <X className="h-3 w-3" /> Clear dates
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Accounting convention note */}
      <div className="rounded-md border border-blue-200 bg-blue-50/50 px-3 py-2 text-[11px] text-blue-900 flex items-start gap-2">
        <span className="font-semibold shrink-0">Convention:</span>
        <span>Positive balances are outstanding amounts owed by the student. Negative balances are credits held for the student. Closing = Opening + Charges − Discounts − Waivers − Allocations + Refunds.</span>
      </div>

      {/* Table */}
      {dateFiltered.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="No fee instances"
          description="No fee instances match these filters. Use “Add Fee Instance” to create one."
        />
      ) : (
        <div className="max-h-[calc(100vh-440px)] min-h-[260px] overflow-auto custom-scroll">
          <Table>
            <TableHeader className="sticky top-0 bg-card z-10 border-b">
              <TableRow className="hover:bg-transparent">
                <TableHead className={TH}>Student</TableHead>
                <TableHead className={TH}>Description</TableHead>
                <TableHead className={cn(TH, 'text-right')}>Opening</TableHead>
                <TableHead className={cn(TH, 'text-right')}>Charge</TableHead>
                <TableHead className={cn(TH, 'text-right')}>Discount</TableHead>
                <TableHead className={cn(TH, 'text-right')}>Waiver</TableHead>
                <TableHead className={cn(TH, 'text-right')}>Allocation</TableHead>
                <TableHead className={cn(TH, 'text-right')}>Credit</TableHead>
                <TableHead className={cn(TH, 'text-right')}>Refund</TableHead>
                <TableHead className={cn(TH, 'text-right')}>Closing</TableHead>
                <TableHead className={TH}>Status</TableHead>
                <TableHead className={TH}>Due</TableHead>
                <TableHead className="w-10"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ledger.rows.map(({ fi, opening, charge, discount, waiver, allocation, credit, refund, closing }) => (
                <TableRow key={fi.id} className="hover:bg-muted/30 transition-colors">
                  <TableCell className="text-[13px]">
                    <div className="min-w-0">
                      <p className="font-medium truncate">{fi.student?.name || '—'}</p>
                      <p className="text-xs text-muted-foreground font-mono">{fi.student?.studentCode || ''}</p>
                    </div>
                  </TableCell>
                  <TableCell className="text-[13px]">
                    <p className="truncate max-w-[160px]">{fi.description}</p>
                    <p className="text-[10px] text-muted-foreground font-mono truncate max-w-[160px]">{fi.id}</p>
                    {fi.feePlan && <p className="text-xs text-muted-foreground truncate max-w-[160px]">{fi.feePlan.name}</p>}
                  </TableCell>
                  <TableCell className="text-[13px] text-right tabular-nums">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="cursor-help">
                          {opening === 0 ? <span className="text-muted-foreground">—</span> : <span className="tabular-nums text-muted-foreground">{inr(opening)}</span>}
                        </span>
                      </TooltipTrigger>
                      <TooltipContent side="top" className="text-xs">
                        {opening === 0
                          ? 'Opening balance for new fee instance'
                          : `Carried forward from prior instance: ${inr(opening)}`}
                      </TooltipContent>
                    </Tooltip>
                  </TableCell>
                  <TableCell className="text-[13px] text-right tabular-nums font-medium">{inr(charge)}</TableCell>
                  <TableCell className="text-[13px] text-right">
                    {Money(discount, 'muted')}
                  </TableCell>
                  <TableCell className="text-[13px] text-right">
                    {waiver > 0 ? <span className="text-amber-700 tabular-nums">{inr(waiver)}</span> : <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell className="text-[13px] text-right">
                    {Money(allocation, 'positive')}
                  </TableCell>
                  <TableCell className="text-[13px] text-right">
                    {Money(credit, 'positive')}
                  </TableCell>
                  <TableCell className="text-[13px] text-right">
                    {Money(refund, 'negative')}
                  </TableCell>
                  <TableCell className="text-[13px] text-right tabular-nums">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="cursor-help">
                          {closing > 0
                            ? <span className="text-red-700 font-medium">Outstanding {inr(closing)}</span>
                            : closing < 0
                              ? <span className="text-emerald-700 font-medium">Credit {inr(Math.abs(closing))}</span>
                              : <span className="text-muted-foreground">Settled</span>}
                        </span>
                      </TooltipTrigger>
                      <TooltipContent side="top" className="text-xs max-w-xs">
                        {closingBalanceLabel(closing, inr)}
                        <br />
                        <span className="text-muted-foreground">Positive = outstanding owed. Negative = credit held for student.</span>
                      </TooltipContent>
                    </Tooltip>
                  </TableCell>
                  <TableCell><StatusBadge status={fi.status} size="sm" /></TableCell>
                  <TableCell className="text-[13px] text-muted-foreground whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <CalendarClock className="h-3 w-3" />
                      <span>{fmtDate(fi.dueDate)}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="sm" className="h-7 w-7 p-0" aria-label="Fee actions">
                          <MoreVertical className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-44">
                        <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">Fee actions</DropdownMenuLabel>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => onAction(fi, 'waiver')} className="gap-2 text-xs text-amber-700 focus:text-amber-700">
                          <Ban className="h-3.5 w-3.5" /> Apply waiver
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => onAction(fi, 'refund')} className="gap-2 text-xs text-pink-700 focus:text-pink-700">
                          <RotateCcw className="h-3.5 w-3.5" /> Record refund
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => onAction(fi, 'late_fee')} className="gap-2 text-xs text-red-700 focus:text-red-700">
                          <TrendingUp className="h-3.5 w-3.5" /> Add late fee
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
              {/* Summary footer row */}
              <TableRow className="border-t-2 bg-muted/40 hover:bg-muted/40 font-medium">
                <TableCell colSpan={2} className="text-[11px] uppercase tracking-wider text-muted-foreground">
                  Totals ({ledger.rows.length} instance{ledger.rows.length === 1 ? '' : 's'})
                </TableCell>
                <TableCell className="text-[13px] text-right tabular-nums text-muted-foreground">
                  {ledger.totals.opening === 0 ? '—' : inr(ledger.totals.opening)}
                </TableCell>
                <TableCell className="text-[13px] text-right tabular-nums">{inr(ledger.totals.charge)}</TableCell>
                <TableCell className="text-[13px] text-right tabular-nums">
                  {ledger.totals.discount === 0 ? <span className="text-muted-foreground">—</span> : <span className="text-amber-700">{inr(ledger.totals.discount)}</span>}
                </TableCell>
                <TableCell className="text-[13px] text-right tabular-nums">
                  {ledger.totals.waiver === 0 ? <span className="text-muted-foreground">—</span> : <span className="text-amber-700">{inr(ledger.totals.waiver)}</span>}
                </TableCell>
                <TableCell className="text-[13px] text-right tabular-nums text-emerald-700">{inr(ledger.totals.allocation)}</TableCell>
                <TableCell className="text-[13px] text-right tabular-nums">
                  {ledger.totals.credit === 0 ? <span className="text-muted-foreground">—</span> : <span className="text-emerald-700">{inr(ledger.totals.credit)}</span>}
                </TableCell>
                <TableCell className="text-[13px] text-right tabular-nums">
                  {ledger.totals.refund === 0 ? <span className="text-muted-foreground">—</span> : <span className="text-red-700">{inr(ledger.totals.refund)}</span>}
                </TableCell>
                <TableCell className="text-[13px] text-right tabular-nums font-semibold">
                  {ledger.totals.closing > 0
                    ? <span className="text-red-700">Outstanding {inr(ledger.totals.closing)}</span>
                    : ledger.totals.closing < 0
                      ? <span className="text-emerald-700">Credit {inr(Math.abs(ledger.totals.closing))}</span>
                      : <span className="text-muted-foreground">Settled</span>}
                </TableCell>
                <TableCell colSpan={3}></TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )
}

// ───────────────────────── Fee Plans tab ─────────────────────────

function PlansTab({ plans }: { plans: FeePlan[] }) {
  if (plans.length === 0) {
    return (
      <div className="rounded-lg border bg-card">
        <EmptyState icon={FileText} title="No fee plans" description="Create a fee plan to define recurring charges like monthly tuition or one-time exam fees." />
      </div>
    )
  }
  return (
    <div className="rounded-lg border bg-card">
      <div className="px-4 py-3 border-b">
        <h2 className="text-sm font-medium">Fee Plans</h2>
        <p className="text-[11px] text-muted-foreground mt-0.5">Reusable charge templates — frequency, amount, active state.</p>
      </div>
      <div className="max-h-[calc(100vh-440px)] min-h-[200px] overflow-auto">
        <Table>
          <TableHeader className="sticky top-0 bg-card z-10 border-b">
            <TableRow className="hover:bg-transparent">
              <TableHead className={TH}>Name</TableHead>
              <TableHead className={TH}>Frequency</TableHead>
              <TableHead className={cn(TH, 'text-right')}>Amount</TableHead>
              <TableHead className={TH}>State</TableHead>
              <TableHead className={TH}>Created</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {plans.map(p => (
              <TableRow key={p.id} className="hover:bg-muted/30 transition-colors">
                <TableCell className="text-[13px] font-medium">{p.name}</TableCell>
                <TableCell className="text-[13px]">
                  <Badge variant="outline" className="capitalize text-[10px] px-1.5 py-0 h-5 font-medium">{p.frequency.replace(/_/g, ' ')}</Badge>
                </TableCell>
                <TableCell className="text-[13px] text-right tabular-nums">{inr(p.amount)}</TableCell>
                <TableCell className="text-[13px]">
                  {p.active
                    ? <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px] px-1.5 py-0 h-5 capitalize">active</Badge>
                    : <Badge variant="outline" className="bg-slate-100 text-slate-600 border-slate-200 text-[10px] px-1.5 py-0 h-5 capitalize">inactive</Badge>}
                </TableCell>
                <TableCell className="text-xs text-muted-foreground tabular-nums">{fmtDate(p.createdAt)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}

// ───────────────────────── New Plan Dialog ─────────────────────────

function NewPlanDialog({ open, onOpenChange, onDone }: {
  open: boolean
  onOpenChange: (o: boolean) => void
  onDone: () => void
}) {
  const [name, setName] = useState('')
  const [frequency, setFrequency] = useState('monthly')
  const [amount, setAmount] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) { setName(''); setFrequency('monthly'); setAmount('') }
  }, [open])

  const submit = async () => {
    if (!name.trim()) { toast.error('Enter a plan name'); return }
    const amt = Number(amount)
    if (!amt || amt <= 0) { toast.error('Enter a valid amount'); return }
    setSaving(true)
    try {
      await api('/api/fee-plans', { method: 'POST', body: JSON.stringify({ name: name.trim(), frequency, amount: amt }) })
      toast.success('Fee plan created')
      onOpenChange(false); onDone()
    } catch (e) { toast.error((e as Error).message) }
    finally { setSaving(false) }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-0 gap-0">
        <div className="px-5 py-4 border-b">
          <DialogTitle className="flex items-center gap-2 text-sm font-semibold">
            <FileText className="h-4 w-4" /> New Fee Plan
          </DialogTitle>
          <DialogDescription className="text-xs mt-1">Define a reusable charge template that can generate fee instances.</DialogDescription>
        </div>
        <div className="px-5 py-4 space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Plan name *</Label>
            <Input className="h-8 text-sm" placeholder="e.g. Monthly Tuition — Batch A" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Frequency *</Label>
            <Select value={frequency} onValueChange={setFrequency}>
              <SelectTrigger className="h-8 text-xs" aria-label="Select option"><SelectValue /></SelectTrigger>
              <SelectContent>
                {FREQUENCIES.map(f => <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Amount (₹) *</Label>
            <Input type="number" className="h-8 text-sm tabular-nums" placeholder="15000" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
        </div>
        <div className="px-5 py-3 border-t flex items-center justify-end gap-2 bg-muted/20">
          <DialogClose asChild><Button variant="outline" size="sm" className="h-8 text-xs">Cancel</Button></DialogClose>
          <Button onClick={submit} disabled={saving} size="sm" className="h-8 text-xs gap-1.5">
            {saving ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving…</> : <>Create plan <ArrowRight className="h-3.5 w-3.5" /></>}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

// ───────────────────────── Add Instance Dialog ─────────────────────────

function AddInstanceDialog({ open, onOpenChange, students, plans, onDone }: {
  open: boolean
  onOpenChange: (o: boolean) => void
  students: Student[]
  plans: FeePlan[]
  onDone: () => void
}) {
  const [studentId, setStudentId] = useState('')
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [feePlanId, setFeePlanId] = useState('__none__')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) {
      setStudentId(students[0]?.id || '')
      setDescription(''); setAmount('')
      setDueDate(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10))
      setFeePlanId('__none__')
    }
  }, [open, students])

  const submit = async () => {
    if (!studentId) { toast.error('Select a student'); return }
    if (!description.trim()) { toast.error('Enter a description'); return }
    const amt = Number(amount)
    if (!amt || amt <= 0) { toast.error('Enter a valid amount'); return }
    if (!dueDate) { toast.error('Pick a due date'); return }
    setSaving(true)
    try {
      await api('/api/fee-instances', {
        method: 'POST',
        body: JSON.stringify({
          studentId,
          description: description.trim(),
          amount: amt,
          dueDate,
          feePlanId: feePlanId === '__none__' ? undefined : feePlanId,
        }),
      })
      toast.success('Fee instance created')
      onOpenChange(false); onDone()
    } catch (e) { toast.error((e as Error).message) }
    finally { setSaving(false) }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-0 gap-0">
        <div className="px-5 py-4 border-b">
          <DialogTitle className="flex items-center gap-2 text-sm font-semibold">
            <BookPlus className="h-4 w-4" /> Add Fee Instance
          </DialogTitle>
          <DialogDescription className="text-xs mt-1">Create a single chargeable fee line for a student.</DialogDescription>
        </div>
        <div className="px-5 py-4 space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Student *</Label>
            <Select value={studentId} onValueChange={setStudentId}>
              <SelectTrigger className="h-8 text-xs" aria-label="Select student"><SelectValue placeholder="Select student" /></SelectTrigger>
              <SelectContent>
                {students.length === 0 && <div className="px-2 py-1.5 text-xs text-muted-foreground">No students — import students first.</div>}
                {students.map(s => <SelectItem key={s.id} value={s.id}>{s.name} ({s.studentCode})</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Description *</Label>
            <Input className="h-8 text-sm" placeholder="e.g. Tuition Fee — April 2025" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Amount (₹) *</Label>
              <Input type="number" className="h-8 text-sm tabular-nums" placeholder="15000" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Due date *</Label>
              <Input type="date" className="h-8 text-xs" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Fee plan (optional)</Label>
            <Select value={feePlanId} onValueChange={setFeePlanId}>
              <SelectTrigger className="h-8 text-xs" aria-label="None"><SelectValue placeholder="None" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">— None —</SelectItem>
                {plans.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="px-5 py-3 border-t flex items-center justify-end gap-2 bg-muted/20">
          <DialogClose asChild><Button variant="outline" size="sm" className="h-8 text-xs">Cancel</Button></DialogClose>
          <Button onClick={submit} disabled={saving} size="sm" className="h-8 text-xs gap-1.5">
            {saving ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving…</> : <>Create instance <ArrowRight className="h-3.5 w-3.5" /></>}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

// ───────────────────────── Action Dialog (waiver / refund / late_fee) ─────────────────────────

function ActionDialog({ state, onOpenChange, onDone }: {
  state: { instance: FeeInstance; action: ActionKind } | null
  onOpenChange: (o: boolean) => void
  onDone: () => void
}) {
  const [amount, setAmount] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (state) setAmount('')
  }, [state])

  if (!state) return null
  const { instance, action } = state

  const config = {
    waiver: {
      title: 'Apply waiver',
      description: `Waive off part or all of the outstanding balance for ${instance.student?.name || 'this student'}. The fee instance will be marked as waived and removed from overdue tracking.`,
      label: 'Waiver amount (₹)',
      icon: Ban,
      accent: 'text-amber-700',
      actionLabel: 'Apply waiver',
      body: () => ({ waiver: Number(amount), status: 'waived' }),
    },
    refund: {
      title: 'Record refund',
      description: `Record a refund against ${instance.student?.name || 'this student'}'s fee. The instance will be marked as refunded and excluded from collection totals.`,
      label: 'Refund amount (₹)',
      icon: RotateCcw,
      accent: 'text-pink-700',
      actionLabel: 'Record refund',
      body: () => ({ refundAmount: Number(amount), status: 'refunded' }),
    },
    late_fee: {
      title: 'Add late fee',
      description: `Add a late-payment fee to ${instance.student?.name || 'this student'}'s fee instance. The outstanding balance will increase by the entered amount.`,
      label: 'Late fee amount (₹)',
      icon: TrendingUp,
      accent: 'text-red-700',
      actionLabel: 'Add late fee',
      body: () => ({ lateFee: Number(amount) }),
    },
  }[action]

  const submit = async () => {
    const amt = Number(amount)
    if (!amt || amt <= 0) { toast.error('Enter a valid amount'); return }
    setLoading(true)
    try {
      await api(`/api/fee-instances/${instance.id}`, { method: 'PATCH', body: JSON.stringify(config.body()) })
      toast.success(`${config.title} applied`)
      onOpenChange(false); onDone()
    } catch (e) { toast.error((e as Error).message) }
    finally { setLoading(false) }
  }

  const outstanding = Math.max(0, instance.amount - instance.paidAmount - instance.discount - instance.scholarship - instance.waiver)

  return (
    <AlertDialog open={!!state} onOpenChange={onOpenChange}>
      <AlertDialogContent className="p-0 gap-0 max-w-md">
        <AlertDialogHeader className="px-5 py-4 border-b">
          <AlertDialogTitle className="flex items-center gap-2 text-sm font-semibold">
            <config.icon className={cn('h-4 w-4', config.accent)} />
            {config.title}
          </AlertDialogTitle>
          <AlertDialogDescription className="text-xs leading-relaxed">{config.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <div className="px-5 py-4 space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">{config.label} *</Label>
            <Input
              type="number"
              autoFocus
              placeholder="0"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="h-8 text-sm tabular-nums"
            />
          </div>
          <div className="rounded-md border bg-muted/30 p-2.5 grid grid-cols-3 gap-2">
            <div>
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Original</p>
              <p className="text-[13px] font-medium tabular-nums mt-0.5">{inr(instance.amount)}</p>
            </div>
            <div className="border-l pl-2">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Paid</p>
              <p className="text-[13px] font-medium tabular-nums mt-0.5">{inr(instance.paidAmount)}</p>
            </div>
            <div className="border-l pl-2">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Outstanding</p>
              <p className="text-[13px] font-medium tabular-nums mt-0.5">{inr(outstanding)}</p>
            </div>
          </div>
        </div>
        <AlertDialogFooter className="px-5 py-3 border-t flex items-center justify-end gap-2 bg-muted/20">
          <AlertDialogCancel disabled={loading} className="h-8 text-xs">Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => { e.preventDefault(); submit() }}
            disabled={loading}
            className="h-8 text-xs gap-1.5"
          >
            {loading ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Processing…</> : config.actionLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
