'use client'
import { useEffect, useState, useCallback, useMemo } from 'react'
import { api, inr, fmtDate } from '@/lib/api'
import { StatusBadge } from '@/components/shared/status-badge'
import { EmptyState, LoadingState, ErrorState, TableSkeleton } from '@/components/shared/states'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Switch } from '@/components/ui/switch'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Table, TableHeader, TableBody, TableRow, TableHead, TableCell,
} from '@/components/ui/table'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
  DialogFooter, DialogClose,
} from '@/components/ui/dialog'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
  DropdownMenuSeparator, DropdownMenuLabel,
} from '@/components/ui/dropdown-menu'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { toast } from 'sonner'
import {
  Search, RefreshCw, UserPlus, Users, Phone, MessageCircle, Plus,
  IdCard, GraduationCap, AlertTriangle, Send, History, Receipt,
  ChevronDown, Download, CheckSquare, MessageSquare, Info,
} from 'lucide-react'
import { cn } from '@/lib/utils'

// ───────────────────────────── Types ─────────────────────────────

interface Batch { id: string; name: string; code: string }
interface Branch { id: string; name: string }

interface StudentContact {
  id: string
  relation: string
  name: string
  phone: string
  isPrimary: boolean
}

interface PayerAlias {
  id: string
  aliasName: string
  aliasPhone: string | null
  source: string
  createdAt: string
}

interface FeeInstance {
  id: string
  description: string
  amount: number
  paidAmount: number
  discount: number
  scholarship: number
  waiver: number
  dueDate: string
  status: string
}

interface Consent {
  id: string
  channel: string
  status: string
  method: string | null
  updatedAt: string
}

interface Student {
  id: string
  studentCode: string
  name: string
  branchId: string | null
  batchId: string | null
  active: boolean
  createdAt?: string
  batch?: Batch | null
  branch?: Branch | null
  contacts: StudentContact[]
  aliases: PayerAlias[]
  feeInstances: FeeInstance[]
  consents: Consent[]
  openBalance: number
}

// ───────────────────────────── View ─────────────────────────────

export function StudentsView() {
  const [students, setStudents] = useState<Student[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [batchId, setBatchId] = useState('all')
  const [activeOnly, setActiveOnly] = useState(true)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkAction, setBulkAction] = useState<string | null>(null)
  const [bulkProcessing, setBulkProcessing] = useState(false)

  const allSelected = students.length > 0 && selectedIds.size === students.length
  const someSelected = selectedIds.size > 0 && !allSelected

  const toggleAll = () => {
    if (allSelected) setSelectedIds(new Set())
    else setSelectedIds(new Set(students.map(s => s.id)))
  }
  const toggleOne = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const exportSelectedCSV = () => {
    const selected = students.filter(s => selectedIds.has(s.id))
    if (selected.length === 0) { toast.error('No students selected'); return }
    const headers = ['Student Code', 'Name', 'Batch', 'Branch', 'Active', 'Open Balance', 'Parent Contact', 'Consent']
    const rows = selected.map(s => {
      const c = s.contacts.find(cc => cc.isPrimary) || s.contacts[0]
      const consent = s.consents.find(cc => cc.channel === 'whatsapp')
      return [
        s.studentCode,
        s.name,
        s.batch?.name || '',
        s.branch?.name || '',
        s.active ? 'Yes' : 'No',
        String(s.openBalance),
        c ? `${c.name} (${c.phone})` : '',
        consent?.status || 'pending',
      ].map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')
    })
    const csv = [headers.map(h => `"${h}"`).join(','), ...rows].join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `students-export-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast.success(`Exported ${selected.length} student${selected.length !== 1 ? 's' : ''} to CSV`)
  }

  const bulkSendReminder = async () => {
    setBulkProcessing(true)
    let sent = 0
    let skipped = 0
    try {
      for (const s of students.filter(st => selectedIds.has(st.id))) {
        const consent = s.consents.find(c => c.channel === 'whatsapp')
        if (!consent || consent.status !== 'granted') { skipped++; continue }
        if (s.openBalance <= 0) { skipped++; continue }
        try {
          await api('/api/messages/send', {
            method: 'POST',
            body: JSON.stringify({ studentId: s.id, templateKey: 'remaining' }),
          })
          sent++
        } catch { skipped++ }
      }
      toast.success(`Sent ${sent} reminder${sent !== 1 ? 's' : ''}${skipped > 0 ? ` · ${skipped} skipped (no consent/balance)` : ''}`)
      setSelectedIds(new Set())
      setBulkAction(null)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBulkProcessing(false)
    }
  }

  const load = useCallback(() => {
    setLoading(true); setError(null)
    const params = new URLSearchParams()
    if (search) params.set('search', search)
    if (batchId !== 'all') params.set('batchId', batchId)
    // The API treats anything other than 'true'/'false' as "no filter"
    params.set('active', activeOnly ? 'true' : 'all')
    api<Student[]>(`/api/students?${params.toString()}`)
      .then(setStudents)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [search, batchId, activeOnly])


  useEffect(() => { load() }, [load])

  // Derive batches & branches from the existing students list (no extra API call).
  const batches = useMemo(() => {
    const map = new Map<string, Batch>()
    students.forEach((s) => { if (s.batch) map.set(s.batch.id, s.batch) })
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name))
  }, [students])

  const branches = useMemo(() => {
    const map = new Map<string, Branch>()
    students.forEach((s) => { if (s.branch) map.set(s.branch.id, s.branch) })
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name))
  }, [students])

  const selectedStudent = students.find((s) => s.id === selectedId) || null

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Students</h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Manage student records, parent contacts, fee instances and payer aliases.
          </p>
        </div>
        <div className="flex gap-2 self-start sm:self-auto">
          <Button variant="outline" size="sm" onClick={load} className="h-8 gap-1.5 text-xs">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </Button>
          <Button size="sm" onClick={() => setAddOpen(true)} className="h-8 gap-1.5 text-xs">
            <UserPlus className="h-3.5 w-3.5" /> Add student
          </Button>
        </div>
      </div>

      {/* Filter bar — flat panel */}
      <div className="rounded-lg border bg-card p-3">
        <div className="flex flex-col md:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search by name or student code…"
              className="h-8 pl-8 text-xs"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select value={batchId} onValueChange={setBatchId}>
            <SelectTrigger className="h-8 md:w-[220px] text-xs w-full" aria-label="Filter by batch">
              <SelectValue placeholder="Batch" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All batches</SelectItem>
              {batches.map((b) => (
                <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex items-center gap-2 h-8 px-3 border rounded-md bg-background">
            <Switch
              id="active-only"
              checked={activeOnly}
              onCheckedChange={setActiveOnly}
            />
            <Label htmlFor="active-only" className="text-xs cursor-pointer">Active only</Label>
          </div>
        </div>
      </div>

      {/* Table / states */}
      {loading && students.length === 0 ? (
        <div className="rounded-lg border bg-card p-4"><TableSkeleton rows={10} cols={7} /></div>
      ) : error ? (
        <div className="rounded-lg border bg-card p-4"><ErrorState message={error} onRetry={load} /></div>
      ) : students.length === 0 ? (
        <div className="rounded-lg border bg-card p-4">
          <EmptyState
            icon={Users}
            title="No students found"
            description="No students match your filters. Add a student manually or import via CSV."
            action={
              <Button size="sm" onClick={() => setAddOpen(true)} className="h-8 gap-1.5 text-xs">
                <UserPlus className="h-3.5 w-3.5" /> Add student
              </Button>
            }
          />
        </div>
      ) : (
        <div className="rounded-lg border bg-card overflow-hidden">
          {selectedIds.size > 0 && (
            <div className="flex items-center gap-2 border-b bg-primary/5 px-3 py-2 animate-in fade-in duration-150">
              <Badge variant="outline" className="bg-primary/10 text-primary border-primary/30 gap-1 h-6 text-[11px]">
                <CheckSquare className="h-3 w-3" /> <span className="tabular-nums">{selectedIds.size}</span> selected
              </Badge>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" className="h-7 gap-1.5 text-xs">
                    Bulk action <ChevronDown className="h-3 w-3" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-52">
                  <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">Apply to {selectedIds.size} student{selectedIds.size !== 1 ? 's' : ''}</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => setBulkAction('send_reminder')} className="gap-2 text-xs text-emerald-700">
                    <MessageSquare className="h-3.5 w-3.5" /> Send WhatsApp reminder
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={exportSelectedCSV} className="gap-2 text-xs">
                    <Download className="h-3.5 w-3.5" /> Export as CSV
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button variant="outline" size="sm" className="h-7 gap-1.5 text-xs" onClick={exportSelectedCSV}>
                <Download className="h-3 w-3" /> Export
              </Button>
              <Button variant="ghost" size="sm" className="h-7 text-xs ml-auto" onClick={() => setSelectedIds(new Set())}>
                Clear
              </Button>
            </div>
          )}
          <div className="max-h-[calc(100vh-260px)] overflow-auto custom-scroll">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 sticky top-0 z-10 hover:bg-muted/40">
                  <TableHead className="w-[40px] h-9">
                    <Checkbox
                      checked={allSelected ? true : someSelected ? 'indeterminate' : false}
                      onCheckedChange={toggleAll}
                      aria-label="Select all students"
                    />
                  </TableHead>
                  <TableHead className="min-w-[120px] text-[10px] uppercase tracking-wider text-muted-foreground h-9">Student Code</TableHead>
                  <TableHead className="min-w-[160px] text-[10px] uppercase tracking-wider text-muted-foreground h-9">Name</TableHead>
                  <TableHead className="min-w-[140px] text-[10px] uppercase tracking-wider text-muted-foreground h-9">Batch</TableHead>
                  <TableHead className="min-w-[120px] text-[10px] uppercase tracking-wider text-muted-foreground h-9">Branch</TableHead>
                  <TableHead className="min-w-[80px] text-[10px] uppercase tracking-wider text-muted-foreground h-9">Active</TableHead>
                  <TableHead className="min-w-[130px] text-right text-[10px] uppercase tracking-wider text-muted-foreground h-9">Open Balance</TableHead>
                  <TableHead className="min-w-[150px] text-[10px] uppercase tracking-wider text-muted-foreground h-9">Contact</TableHead>
                  <TableHead className="min-w-[110px] text-[10px] uppercase tracking-wider text-muted-foreground h-9">Consent</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {students.map((s) => {
                  const primaryContact = s.contacts.find((c) => c.isPrimary) || s.contacts[0]
                  const consent = s.consents.find((c) => c.channel === 'whatsapp')
                  const isSelected = selectedIds.has(s.id)
                  return (
                    <TableRow
                      key={s.id}
                      className={cn('cursor-pointer text-[13px] transition-colors hover:bg-muted/30 even:bg-muted/20', isSelected && 'bg-primary/5')}
                      onClick={() => setSelectedId(s.id)}
                    >
                      <TableCell className="py-2" onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => toggleOne(s.id)}
                          aria-label={`Select ${s.name}`}
                        />
                      </TableCell>
                      <TableCell className="py-2 font-mono text-[11px] tabular-nums">{s.studentCode}</TableCell>
                      <TableCell className="py-2"><span className="font-medium">{s.name}</span></TableCell>
                      <TableCell className="py-2 text-muted-foreground">
                        {s.batch?.name || '—'}
                      </TableCell>
                      <TableCell className="py-2 text-muted-foreground">
                        {s.branch?.name || '—'}
                      </TableCell>
                      <TableCell className="py-2">
                        {s.active ? (
                          <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px] capitalize h-5 px-1.5">active</Badge>
                        ) : (
                          <Badge variant="outline" className="bg-slate-100 text-slate-600 border-slate-200 text-[10px] capitalize h-5 px-1.5">inactive</Badge>
                        )}
                      </TableCell>
                      <TableCell className={cn('py-2 text-right font-semibold', s.openBalance > 0 ? 'text-amber-700' : 'text-emerald-700')}>
                        <span className="tabular-nums">{inr(s.openBalance)}</span>
                      </TableCell>
                      <TableCell className="py-2">
                        {primaryContact ? (
                          <div>
                            <div className="font-mono text-[11px] tabular-nums">{primaryContact.phone}</div>
                            <div className="text-[11px] text-muted-foreground truncate max-w-[150px]">{primaryContact.name}</div>
                          </div>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="py-2">
                        <StatusBadge status={consent?.status || 'pending'} size="sm" />
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {/* Add student dialog */}
      <AddStudentDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        batches={batches}
        branches={branches}
        onCreated={load}
      />

      {/* Detail dialog */}
      <StudentDetailDialog
        student={selectedStudent}
        onClose={() => setSelectedId(null)}
        onChanged={load}
      />

      {/* Bulk action confirmation dialog */}
      <AlertDialog open={!!bulkAction} onOpenChange={(o) => !o && setBulkAction(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {bulkAction === 'send_reminder' && `Send WhatsApp reminder to ${selectedIds.size} student(s)?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {bulkAction === 'send_reminder' && 'A "remaining amount" reminder will be sent to each selected student with granted WhatsApp consent and an outstanding balance. Students without consent or balance will be skipped.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkProcessing}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); bulkSendReminder() }}
              disabled={bulkProcessing}
              className="bg-emerald-600 hover:bg-emerald-700"
            >
              {bulkProcessing ? 'Sending…' : 'Confirm & Send'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

// ───────────────────────────── Add Student Dialog ─────────────────────────────

interface AddStudentForm {
  studentCode: string
  name: string
  batchId: string
  branchName: string
  parentName: string
  parentPhone: string
}

const EMPTY_FORM: AddStudentForm = {
  studentCode: '', name: '', batchId: '', branchName: '', parentName: '', parentPhone: '',
}

function AddStudentDialog({
  open, onOpenChange, batches, branches, onCreated,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  batches: Batch[]
  branches: Branch[]
  onCreated: () => void
}) {
  const [form, setForm] = useState<AddStudentForm>(EMPTY_FORM)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) setForm(EMPTY_FORM)
  }, [open])

  const submit = async () => {
    if (!form.studentCode.trim()) { toast.error('Student code is required'); return }
    if (!form.name.trim()) { toast.error('Student name is required'); return }
    if (!form.parentPhone.trim()) { toast.error('Parent phone is required'); return }

    setSaving(true)
    // Match branch by typed name (case-insensitive). If no match, branch left null.
    const matchedBranch = branches.find(
      (b) => b.name.toLowerCase() === form.branchName.trim().toLowerCase()
    )
    if (form.branchName.trim() && !matchedBranch) {
      toast.warning(`Branch "${form.branchName.trim()}" not found — student created without branch.`)
    }
    const body = {
      studentCode: form.studentCode.trim(),
      name: form.name.trim(),
      batchId: form.batchId || undefined,
      branchId: matchedBranch?.id,
      active: true,
      contacts: form.parentName.trim()
        ? [{
            relation: 'parent',
            name: form.parentName.trim(),
            phone: form.parentPhone.trim(),
            isPrimary: true,
          }]
        : [{
            relation: 'parent',
            name: 'Primary contact',
            phone: form.parentPhone.trim(),
            isPrimary: true,
          }],
    }
    try {
      await api('/api/students', { method: 'POST', body: JSON.stringify(body) })
      toast.success('Student added')
      onOpenChange(false)
      onCreated()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <UserPlus className="h-4 w-4" /> Add Student
          </DialogTitle>
          <DialogDescription className="text-xs">
            Create a new student record with the primary parent contact.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="sc" className="text-xs">Student Code *</Label>
            <Input
              id="sc"
              className="h-8 text-xs font-mono tabular-nums"
              value={form.studentCode}
              onChange={(e) => setForm((f) => ({ ...f, studentCode: e.target.value }))}
              placeholder="e.g. STU-2024-001"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="name" className="text-xs">Name *</Label>
            <Input
              id="name"
              className="h-8 text-xs"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Full name"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="batch" className="text-xs">Batch</Label>
            <Select
              value={form.batchId}
              onValueChange={(v) => setForm((f) => ({ ...f, batchId: v }))}
            >
              <SelectTrigger id="batch" className="h-8 w-full text-xs" aria-label="Filter by batch">
                <SelectValue placeholder="Select batch" />
              </SelectTrigger>
              <SelectContent>
                {batches.length === 0 ? (
                  <SelectItem value="_none" disabled>No batches available</SelectItem>
                ) : (
                  batches.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)
                )}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="branch" className="text-xs">Branch (type existing name)</Label>
            <Input
              id="branch"
              className="h-8 text-xs"
              list="branches-list"
              value={form.branchName}
              onChange={(e) => setForm((f) => ({ ...f, branchName: e.target.value }))}
              placeholder="Branch name"
            />
            <datalist id="branches-list">
              {branches.map((b) => <option key={b.id} value={b.name} />)}
            </datalist>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pname" className="text-xs">Parent Name</Label>
            <Input
              id="pname"
              className="h-8 text-xs"
              value={form.parentName}
              onChange={(e) => setForm((f) => ({ ...f, parentName: e.target.value }))}
              placeholder="Parent / guardian name"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pphone" className="text-xs">Parent Phone *</Label>
            <Input
              id="pphone"
              className="h-8 text-xs font-mono tabular-nums"
              value={form.parentPhone}
              onChange={(e) => setForm((f) => ({ ...f, parentPhone: e.target.value }))}
              placeholder="+91…"
            />
          </div>
        </div>

        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline" size="sm" className="h-8 text-xs">Cancel</Button>
          </DialogClose>
          <Button onClick={submit} disabled={saving} size="sm" className="h-8 gap-1.5 text-xs">
            {saving ? 'Saving…' : <><UserPlus className="h-3.5 w-3.5" /> Add student</>}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ───────────────────────────── Student Detail Dialog ─────────────────────────────

function StudentDetailDialog({
  student, onClose, onChanged,
}: {
  student: Student | null
  onClose: () => void
  onChanged: () => void
}) {
  const [aliasName, setAliasName] = useState('')
  const [aliasPhone, setAliasPhone] = useState('')
  const [aliasSource, setAliasSource] = useState('manual')
  const [savingAlias, setSavingAlias] = useState(false)

  useEffect(() => {
    if (!student) {
      setAliasName(''); setAliasPhone(''); setAliasSource('manual')
    }
  }, [student])

  if (!student) return null

  const primaryContact = student.contacts.find((c) => c.isPrimary) || student.contacts[0]
  const consent = student.consents.find((c) => c.channel === 'whatsapp')
  const totalDue = student.feeInstances.reduce(
    (s, f) => s + (f.amount - f.discount - f.waiver), 0
  )
  const totalPaid = student.feeInstances.reduce((s, f) => s + f.paidAmount, 0)
  const creditBalance = Math.max(0, totalPaid - totalDue)
  // Find fee instances where the student overpaid (paidAmount > net charge).
  // These are the source of the credit balance — we surface them so the
  // operator can see exactly which payment created the credit and why it
  // isn't shown as "Paid" alone.
  const overpaidInstances = student.feeInstances.filter(
    (f) => f.paidAmount > (f.amount - f.discount - f.waiver - f.scholarship)
  )

  const addAlias = async () => {
    if (!aliasName.trim()) { toast.error('Alias name is required'); return }
    setSavingAlias(true)
    try {
      await api(`/api/students/${student.id}/aliases`, {
        method: 'POST',
        body: JSON.stringify({
          aliasName: aliasName.trim(),
          aliasPhone: aliasPhone.trim() || undefined,
          source: aliasSource,
        }),
      })
      toast.success('Payer alias added')
      setAliasName(''); setAliasPhone('')
      onChanged()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSavingAlias(false)
    }
  }

  return (
    <Dialog open={!!student} onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] flex flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 px-5 py-4 border-b">
          <DialogTitle className="flex items-center gap-2 text-base">
            {student.name}
            {student.active ? (
              <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px] capitalize h-5 px-1.5">active</Badge>
            ) : (
              <Badge variant="outline" className="bg-slate-100 text-slate-600 border-slate-200 text-[10px] capitalize h-5 px-1.5">inactive</Badge>
            )}
          </DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span className="font-mono tabular-nums">{student.studentCode}</span>
            {student.batch && <span>· {student.batch.name}</span>}
            {student.branch && <span>· {student.branch.name}</span>}
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="flex-1 min-h-0">
          <div className="divide-y">
            {/* Summary tiles */}
            <section className="px-5 py-3 grid grid-cols-4 gap-2">
              <SummaryTile label="Total Due" value={inr(totalDue)} />
              <SummaryTile label="Total Paid" value={inr(totalPaid)} accent="emerald" />
              <SummaryTile label="Open Balance" value={inr(Math.max(0, student.openBalance))} accent={student.openBalance > 0 ? 'amber' : 'default'} />
              {creditBalance > 0 && <SummaryTile label="Credit Balance" value={inr(creditBalance)} accent="emerald" />}
            </section>

            {/* Overpayment / credit balance explanation */}
            {creditBalance > 0 && overpaidInstances.length > 0 && (
              <section className="px-5 py-3 border-t bg-emerald-50/40">
                <div className="rounded-md border border-emerald-200 bg-card p-3">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 flex items-center gap-1.5">
                    <Info className="h-3.5 w-3.5" /> Credit balance explanation
                  </h4>
                  <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
                    This student has a <span className="font-semibold text-emerald-700 tabular-nums">{inr(creditBalance)}</span> credit balance because some payments exceeded the outstanding fee amount. The surplus is held as credit and will be applied to the next fee instance automatically.
                  </p>
                  <ul className="mt-2 space-y-1 text-xs">
                    {overpaidInstances.map((f) => {
                      const net = f.amount - f.discount - f.waiver - f.scholarship
                      const surplus = f.paidAmount - net
                      return (
                        <li key={f.id} className="flex items-start gap-2">
                          <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
                          <span className="text-muted-foreground">
                            <span className="font-medium text-foreground">{f.description}</span> — charged <span className="tabular-nums">{inr(net)}</span>, received <span className="tabular-nums">{inr(f.paidAmount)}</span>, surplus held as credit: <span className="font-semibold text-emerald-700 tabular-nums">{inr(surplus)}</span>
                          </span>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              </section>
            )}

            {/* Contacts */}
            <DetailSection icon={Phone} title="Contacts">
              {student.contacts.length === 0 ? (
                <p className="text-xs text-muted-foreground">No contacts on file.</p>
              ) : (
                <div className="space-y-1.5">
                  {student.contacts.map((c) => (
                    <div key={c.id} className="flex items-center justify-between rounded-md border p-2 text-xs">
                      <div>
                        <span className="font-medium">{c.name}</span>
                        <span className="text-muted-foreground ml-2 capitalize">({c.relation})</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono tabular-nums">{c.phone}</span>
                        {c.isPrimary && (
                          <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px] capitalize h-5 px-1.5">primary</Badge>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </DetailSection>

            {/* Fee instances */}
            <DetailSection icon={GraduationCap} title="Fee Instances">
              {student.feeInstances.length === 0 ? (
                <p className="text-xs text-muted-foreground">No fee instances.</p>
              ) : (
                <div className="space-y-1.5">
                  {student.feeInstances.map((f) => (
                    <div key={f.id} className="rounded-md border p-2 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-medium truncate">{f.description}</p>
                        <StatusBadge status={f.status} size="sm" />
                      </div>
                      <div className="flex items-center justify-between gap-2 text-muted-foreground">
                        <span className="tabular-nums">Due {fmtDate(f.dueDate)}</span>
                        <span className="tabular-nums">
                          {inr(f.paidAmount)} / {inr(f.amount)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </DetailSection>

            {/* Payer aliases + add form */}
            <DetailSection icon={IdCard} title="Payer Aliases">
              {student.aliases.length > 0 && (
                <div className="space-y-1.5 mb-2">
                  {student.aliases.map((a) => (
                    <div key={a.id} className="flex items-center justify-between rounded-md border p-2 text-xs">
                      <div className="min-w-0">
                        <span className="font-medium">{a.aliasName}</span>
                        {a.aliasPhone && (
                          <span className="text-muted-foreground ml-2 font-mono tabular-nums">{a.aliasPhone}</span>
                        )}
                      </div>
                      <Badge variant="outline" className="capitalize text-[10px] h-5 px-1.5">{a.source}</Badge>
                    </div>
                  ))}
                </div>
              )}
              <div className="rounded-md border border-dashed p-2.5 space-y-2">
                <p className="text-[11px] text-muted-foreground">Add a historical payer name variant</p>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    placeholder="Alias name"
                    className="h-8 text-xs"
                    value={aliasName}
                    onChange={(e) => setAliasName(e.target.value)}
                  />
                  <Input
                    placeholder="Alias phone (optional)"
                    className="h-8 text-xs font-mono tabular-nums"
                    value={aliasPhone}
                    onChange={(e) => setAliasPhone(e.target.value)}
                  />
                </div>
                <div className="flex gap-2">
                  <Select value={aliasSource} onValueChange={setAliasSource}>
                    <SelectTrigger className="h-8 text-xs flex-1" aria-label="Select option">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="manual">manual</SelectItem>
                      <SelectItem value="bank">bank</SelectItem>
                      <SelectItem value="upi">upi</SelectItem>
                      <SelectItem value="gateway">gateway</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button
                    size="sm"
                    className="h-8 gap-1.5 shrink-0 text-xs"
                    onClick={addAlias}
                    disabled={savingAlias}
                  >
                    <Plus className="h-3 w-3" /> {savingAlias ? 'Adding…' : 'Add'}
                  </Button>
                </div>
              </div>
            </DetailSection>

            {/* Payment timeline */}
            <DetailSection icon={History} title="Payment Timeline">
              <PaymentTimeline studentId={student.id} />
            </DetailSection>

            {/* Consent + WhatsApp hint */}
            <DetailSection icon={MessageCircle} title="WhatsApp Consent">
              <div className="flex items-center justify-between rounded-md border p-2.5 text-xs">
                <div>
                  <p className="font-medium capitalize">{consent?.status || 'pending'}</p>
                  {consent?.updatedAt && (
                    <p className="text-[11px] text-muted-foreground tabular-nums">
                      Updated {fmtDate(consent.updatedAt)}
                      {consent.method ? ` · via ${consent.method}` : ''}
                    </p>
                  )}
                </div>
                {consent ? <StatusBadge status={consent.status} size="sm" /> : <StatusBadge status="pending" size="sm" />}
              </div>
              {consent?.status !== 'granted' ? (
                <p className="text-[11px] text-amber-700 mt-1.5 flex items-start gap-1">
                  <AlertTriangle className="h-3 w-3 mt-0.5 shrink-0" />
                  WhatsApp send is blocked until consent is granted. Manage consent in the Messages view.
                </p>
              ) : (
                <p className="text-[11px] text-emerald-700 mt-1.5 flex items-center gap-1">
                  <Send className="h-3 w-3" /> Use the Messages view to send WhatsApp reminders to this parent.
                </p>
              )}
            </DetailSection>
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  )
}

function SummaryTile({
  label, value, accent = 'default',
}: {
  label: string
  value: string
  accent?: 'default' | 'emerald' | 'amber'
}) {
  const accentMap = {
    default: 'text-foreground',
    emerald: 'text-emerald-700',
    amber: 'text-amber-700',
  }
  return (
    <div className="rounded-md border bg-card px-2.5 py-2">
      <p className="text-[10px] text-muted-foreground uppercase tracking-wide">{label}</p>
      <p className={cn('text-sm font-semibold tabular-nums mt-0.5', accentMap[accent])}>{value}</p>
    </div>
  )
}

function DetailSection({
  icon: Icon, title, children,
}: {
  icon: React.ComponentType<{ className?: string }>
  title: string
  children: React.ReactNode
}) {
  return (
    <section className="px-5 py-3">
      <h4 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-1.5">
        <Icon className="h-3.5 w-3.5" /> {title}
      </h4>
      {children}
    </section>
  )
}

// ───────────────────────────── Payment Timeline ─────────────────────────────

interface TimelinePayment {
  id: string
  amount: number
  payerName: string | null
  utr: string | null
  paidAt: string
  status: string
  type: string
  source?: { label: string; type: string } | null
}

interface PaymentWithMatches extends TimelinePayment {
  matches?: { studentId: string; status: string }[]
}

function PaymentTimeline({ studentId }: { studentId: string }) {
  const [matched, setMatched] = useState<PaymentWithMatches[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setLoading(true); setError(null)
    api<PaymentWithMatches[]>('/api/payments?status=all')
      .then(all => {
        setMatched(all.filter(p => p.matches?.some(m => m.studentId === studentId && m.status === 'confirmed')))
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false))
  }, [studentId])

  if (loading) return <div className="space-y-1.5">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-8 rounded bg-muted animate-pulse" />)}</div>
  if (error) return <p className="text-xs text-red-600">{error}</p>
  if (matched.length === 0) {
    return (
      <div className="rounded-md border border-dashed p-3 text-center">
        <Receipt className="h-5 w-5 text-muted-foreground mx-auto mb-1.5" />
        <p className="text-xs text-muted-foreground">No payments matched yet.</p>
      </div>
    )
  }

  const sorted = [...matched].sort((a, b) => new Date(b.paidAt).getTime() - new Date(a.paidAt).getTime())
  const totalPaid = sorted.reduce((s, p) => s + p.amount, 0)

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between rounded-md bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 px-3 py-2 mb-2">
        <span className="text-xs font-medium text-emerald-800 dark:text-emerald-300">Total received (<span className="tabular-nums">{sorted.length}</span> payment{sorted.length !== 1 ? 's' : ''})</span>
        <span className="text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{inr(totalPaid)}</span>
      </div>
      <div className="relative border-l-2 border-muted ml-2 pl-4 space-y-2.5 max-h-48 overflow-y-auto pr-1 custom-scroll">
        {sorted.map(p => (
          <div key={p.id} className="relative">
            <div className="absolute -left-[21px] top-1 flex h-3 w-3 items-center justify-center rounded-full bg-emerald-500 ring-2 ring-background" />
            <div className="rounded-md border p-2 text-xs hover:bg-muted/30 transition-colors">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium tabular-nums">{inr(p.amount)}</span>
                <StatusBadge status={p.status} size="sm" />
              </div>
              <div className="text-[11px] text-muted-foreground mt-0.5 flex flex-wrap gap-x-2">
                <span className="tabular-nums">{fmtDate(p.paidAt)}</span>
                <span>·</span>
                <span className="capitalize">{p.source?.label || p.type}</span>
                {p.utr && <><span>·</span><span className="font-mono truncate max-w-[100px]">{p.utr}</span></>}
              </div>
              {p.payerName && <div className="text-[11px] text-muted-foreground mt-0.5">from {p.payerName}</div>}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
