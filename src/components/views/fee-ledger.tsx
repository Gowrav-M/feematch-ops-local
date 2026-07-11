'use client'
import { useEffect, useState, useMemo, useCallback } from 'react'
import { api, inr, fmtDate } from '@/lib/api'
import { KpiCard } from '@/components/shared/kpi-card'
import { StatusBadge } from '@/components/shared/status-badge'
import { EmptyState, LoadingState, ErrorState, CardSkeleton, TableSkeleton } from '@/components/shared/states'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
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
import { toast } from 'sonner'
import {
  Wallet, CheckCircle2, Clock, CircleSlash, BookPlus, MoreVertical, Ban, RotateCcw,
  TrendingUp, RefreshCw, Search, Receipt, FileText, CalendarClock, Loader2, ArrowRight, X,
} from 'lucide-react'
import { cn } from '@/lib/utils'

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
    const outstanding = (fi: FeeInstance) => Math.max(0, fi.amount - fi.paidAmount - fi.discount - fi.scholarship - fi.waiver)
    const totalDue = instances.reduce((s, fi) => s + outstanding(fi), 0)
    const collected = instances.reduce((s, fi) => s + fi.paidAmount, 0)
    const overdue = instances.filter(fi => fi.status === 'overdue').reduce((s, fi) => s + outstanding(fi), 0)
    const waivedRefunded = instances.reduce((s, fi) => s + fi.waiver + fi.refundAmount, 0)
    return { totalDue, collected, overdue, waivedRefunded }
  }, [instances])

  if (loading && instances.length === 0 && plans.length === 0) return (
    <div className="space-y-6">
      <div>
        <div className="h-7 w-40 rounded-md bg-muted/60 animate-pulse mb-2" />
        <div className="h-4 w-72 rounded-md bg-muted/40 animate-pulse" />
      </div>
      <CardSkeleton count={4} />
      <div className="rounded-lg border p-4">
        <div className="h-9 w-full rounded bg-muted/40 animate-pulse mb-4" />
        <TableSkeleton rows={6} cols={7} />
      </div>
    </div>
  )
  if (error) return <ErrorState message={error} onRetry={load} />

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Fee Ledger</h1>
          <p className="text-sm text-muted-foreground">Fee plans, instances, discounts, waivers, refunds.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={load} className="gap-2"><RefreshCw className="h-3.5 w-3.5" /> Refresh</Button>
          <Button variant="outline" size="sm" className="gap-2" onClick={() => setPlanDialogOpen(true)}><FileText className="h-3.5 w-3.5" /> New Fee Plan</Button>
          <Button size="sm" className="gap-2" onClick={() => setInstanceDialogOpen(true)}><BookPlus className="h-3.5 w-3.5" /> Add Fee Instance</Button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Total Due" value={inr(kpis.totalDue)} icon={Wallet} accent="default" hint={`${instances.length} instances`} />
        <KpiCard label="Total Collected" value={inr(kpis.collected)} icon={CheckCircle2} accent="emerald" />
        <KpiCard label="Overdue Amount" value={inr(kpis.overdue)} icon={Clock} accent="red" hint={`${instances.filter(fi => fi.status === 'overdue').length} overdue`} />
        <KpiCard label="Waived / Refunded" value={inr(kpis.waivedRefunded)} icon={CircleSlash} accent="amber" />
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as 'instances' | 'plans')}>
        <TabsList>
          <TabsTrigger value="instances" className="gap-1.5"><Receipt className="h-3.5 w-3.5" /> Fee Instances ({instances.length})</TabsTrigger>
          <TabsTrigger value="plans" className="gap-1.5"><FileText className="h-3.5 w-3.5" /> Fee Plans ({plans.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="instances" className="mt-4">
          <InstancesTab
            instances={filtered}
            statusFilter={statusFilter}
            setStatusFilter={setStatusFilter}
            search={search}
            setSearch={setSearch}
            onAction={(instance, action) => setActionDialog({ instance, action })}
          />
        </TabsContent>

        <TabsContent value="plans" className="mt-4">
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

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search by student name or code…"
              className="h-9 pl-8 text-sm"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-9 w-full sm:w-44 text-sm"><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              {STATUS_OPTIONS.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button
            variant={showDateFilter || hasDateFilter ? 'default' : 'outline'}
            size="sm"
            className="h-9 gap-1.5"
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
              <Input type="date" className="h-8 text-sm" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] text-muted-foreground">Due to</Label>
              <Input type="date" className="h-8 text-sm" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            </div>
            {hasDateFilter && (
              <Button variant="ghost" size="sm" className="h-8 text-xs gap-1" onClick={() => { setDateFrom(''); setDateTo('') }}>
                <X className="h-3 w-3" /> Clear dates
              </Button>
            )}
          </div>
        )}
      </CardHeader>
      <CardContent className="p-0">
        {dateFiltered.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title="No fee instances"
            description="No fee instances match these filters. Use “Add Fee Instance” to create one."
          />
        ) : (
          <div className="border-t max-h-[calc(100vh-440px)] min-h-[260px] overflow-auto custom-scroll">
            <Table>
              <TableHeader className="sticky top-0 bg-card z-10">
                <TableRow>
                  <TableHead>Student</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="text-right">Paid</TableHead>
                  <TableHead className="text-right">Disc./Waiver</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Due Date</TableHead>
                  <TableHead className="w-10"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {dateFiltered.map(fi => {
                  const discWaiver = fi.discount + fi.scholarship + fi.waiver
                  return (
                    <TableRow key={fi.id} className="transition-colors hover:bg-muted/40 even:bg-muted/20">
                      <TableCell>
                        <div className="min-w-0">
                          <p className="font-medium text-sm truncate">{fi.student?.name || '—'}</p>
                          <p className="text-xs text-muted-foreground font-mono">{fi.student?.studentCode || ''}</p>
                        </div>
                      </TableCell>
                      <TableCell>
                        <p className="text-sm truncate max-w-[180px]">{fi.description}</p>
                        {fi.feePlan && <p className="text-xs text-muted-foreground truncate max-w-[180px]">{fi.feePlan.name}</p>}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-sm">{inr(fi.amount)}</TableCell>
                      <TableCell className="text-right tabular-nums text-sm">
                        {fi.paidAmount > 0
                          ? <span className="text-emerald-700 font-medium">{inr(fi.paidAmount)}</span>
                          : <span className="text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-sm">
                        {discWaiver > 0
                          ? <span className="text-amber-700">{inr(discWaiver)}</span>
                          : <span className="text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell><StatusBadge status={fi.status} /></TableCell>
                      <TableCell className="text-sm">
                        <div className="flex items-center gap-1.5">
                          <CalendarClock className="h-3 w-3 text-muted-foreground" />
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
                            <DropdownMenuLabel className="text-xs">Fee actions</DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onClick={() => onAction(fi, 'waiver')} className="gap-2 text-amber-700 focus:text-amber-700">
                              <Ban className="h-3.5 w-3.5" /> Apply waiver
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => onAction(fi, 'refund')} className="gap-2 text-pink-700 focus:text-pink-700">
                              <RotateCcw className="h-3.5 w-3.5" /> Record refund
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => onAction(fi, 'late_fee')} className="gap-2 text-red-700 focus:text-red-700">
                              <TrendingUp className="h-3.5 w-3.5" /> Add late fee
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

// ───────────────────────── Fee Plans tab ─────────────────────────

function PlansTab({ plans }: { plans: FeePlan[] }) {
  if (plans.length === 0) {
    return (
      <Card>
        <CardContent>
          <EmptyState icon={FileText} title="No fee plans" description="Create a fee plan to define recurring charges like monthly tuition or one-time exam fees." />
        </CardContent>
      </Card>
    )
  }
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Fee Plans</CardTitle>
        <CardDescription className="text-xs">Reusable charge templates — frequency, amount, active state.</CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        <div className="border-t max-h-[calc(100vh-440px)] min-h-[200px] overflow-auto">
          <Table>
            <TableHeader className="sticky top-0 bg-card z-10">
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Frequency</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>State</TableHead>
                <TableHead>Created</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {plans.map(p => (
                <TableRow key={p.id}>
                  <TableCell className="font-medium text-sm">{p.name}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className="capitalize">{p.frequency.replace(/_/g, ' ')}</Badge>
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-sm">{inr(p.amount)}</TableCell>
                  <TableCell>
                    {p.active
                      ? <Badge variant="outline" className="bg-emerald-100 text-emerald-800 border-emerald-200">active</Badge>
                      : <Badge variant="outline" className="bg-slate-100 text-slate-700 border-slate-200">inactive</Badge>}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{fmtDate(p.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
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
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><FileText className="h-4 w-4" /> New Fee Plan</DialogTitle>
          <DialogDescription className="text-xs">Define a reusable charge template that can generate fee instances.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-1">
          <div>
            <Label className="text-xs">Plan name *</Label>
            <Input className="h-9" placeholder="e.g. Monthly Tuition — Batch A" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <Label className="text-xs">Frequency *</Label>
            <Select value={frequency} onValueChange={setFrequency}>
              <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                {FREQUENCIES.map(f => <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Amount (₹) *</Label>
            <Input type="number" className="h-9" placeholder="15000" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
          <Button onClick={submit} disabled={saving} className="gap-1.5">
            {saving ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving…</> : <>Create plan <ArrowRight className="h-3.5 w-3.5" /></>}
          </Button>
        </DialogFooter>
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
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><BookPlus className="h-4 w-4" /> Add Fee Instance</DialogTitle>
          <DialogDescription className="text-xs">Create a single chargeable fee line for a student.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-1">
          <div>
            <Label className="text-xs">Student *</Label>
            <Select value={studentId} onValueChange={setStudentId}>
              <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Select student" /></SelectTrigger>
              <SelectContent>
                {students.length === 0 && <div className="px-2 py-1.5 text-xs text-muted-foreground">No students — import students first.</div>}
                {students.map(s => <SelectItem key={s.id} value={s.id}>{s.name} ({s.studentCode})</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Description *</Label>
            <Input className="h-9" placeholder="e.g. Tuition Fee — April 2025" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Amount (₹) *</Label>
              <Input type="number" className="h-9" placeholder="15000" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Due date *</Label>
              <Input type="date" className="h-9" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
          </div>
          <div>
            <Label className="text-xs">Fee plan (optional)</Label>
            <Select value={feePlanId} onValueChange={setFeePlanId}>
              <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="None" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">— None —</SelectItem>
                {plans.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
          <Button onClick={submit} disabled={saving} className="gap-1.5">
            {saving ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving…</> : <>Create instance <ArrowRight className="h-3.5 w-3.5" /></>}
          </Button>
        </DialogFooter>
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

  return (
    <AlertDialog open={!!state} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <config.icon className={cn('h-4 w-4', config.accent)} />
            {config.title}
          </AlertDialogTitle>
          <AlertDialogDescription>{config.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <div className="space-y-2 py-1">
          <Label className="text-xs">{config.label} *</Label>
          <Input
            type="number"
            autoFocus
            placeholder="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          <div className="rounded-md bg-muted/50 p-2 text-xs text-muted-foreground flex flex-wrap gap-x-3 gap-y-1">
            <span>Original: <b className="text-foreground">{inr(instance.amount)}</b></span>
            <span>Paid: <b className="text-foreground">{inr(instance.paidAmount)}</b></span>
            <span>Outstanding: <b className="text-foreground">{inr(Math.max(0, instance.amount - instance.paidAmount - instance.discount - instance.scholarship - instance.waiver))}</b></span>
          </div>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={loading}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => { e.preventDefault(); submit() }}
            disabled={loading}
            className="gap-1.5"
          >
            {loading ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Processing…</> : config.actionLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
