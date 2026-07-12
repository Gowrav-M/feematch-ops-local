'use client'
import { useEffect, useState, useMemo, useCallback, useRef } from 'react'
import { api, fmtDateTime } from '@/lib/api'
import { StatusBadge } from '@/components/shared/status-badge'
import { EmptyState, LoadingState, ErrorState } from '@/components/shared/states'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose, DialogDescription } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { toast } from 'sonner'
import {
  Upload, Users, Receipt, Landmark, Smartphone, Image as ImageIcon, HandCoins,
  ChevronRight, ChevronDown, FileSpreadsheet, AlertTriangle, CheckCircle2, XCircle,
  RefreshCw, ArrowRight, Wand2, Loader2, FileUp, ClipboardPaste, FileText,
} from 'lucide-react'
import { cn } from '@/lib/utils'

type ImportType = 'students' | 'fee_ledger' | 'bank_statement' | 'upi_export' | 'manual_payment'
type ImportTypeOrScreenshot = ImportType | 'screenshots'

interface ImportRecord {
  id: string
  type: string
  fileName: string | null
  status: string
  totalRows: number
  errorRows: number
  committedRows: number
  rollbackable: boolean
  createdAt: string
  committedAt: string | null
}

interface ImportRow {
  id: string
  rowIndex: number
  rawData: string
  mappedData: string | null
  status: string
  errors: string | null
}

interface ImportDetail extends ImportRecord {
  rows: ImportRow[]
}

const IMPORT_CARDS: {
  type: ImportTypeOrScreenshot
  title: string
  description: string
  icon: React.ComponentType<{ className?: string }>
}[] = [
  { type: 'students', title: 'Student CSV / XLSX', description: 'Bulk-import students with code, name, phone, batch.', icon: Users },
  { type: 'fee_ledger', title: 'Fee Ledger CSV', description: 'Load fee instances per student with due dates.', icon: Receipt },
  { type: 'bank_statement', title: 'Bank Statement CSV', description: 'Import NEFT/RTGS/IMPS credits for matching.', icon: Landmark },
  { type: 'upi_export', title: 'UPI Export', description: 'Import UPI settlement file from PSP.', icon: Smartphone },
  { type: 'screenshots', title: 'Screenshot Batch', description: 'Upload payment screenshots for extraction.', icon: ImageIcon },
  { type: 'manual_payment', title: 'Manual Payment Entry', description: 'Record a single payment by hand (audited).', icon: HandCoins },
]

const SYSTEM_FIELDS: Record<ImportType, string[]> = {
  students: ['studentCode', 'name', 'phone', 'batchId', 'branchId'],
  fee_ledger: ['studentId', 'description', 'amount', 'dueDate'],
  bank_statement: ['amount', 'date', 'payerName', 'payerPhone', 'utr', 'reference'],
  upi_export: ['amount', 'date', 'payerName', 'payerPhone', 'utr', 'reference'],
  manual_payment: ['amount', 'date', 'payerName', 'payerPhone', 'utr', 'reference'],
}

const REQUIRED_FIELDS: Record<ImportType, string[]> = {
  students: ['studentCode', 'name'],
  fee_ledger: ['studentId', 'amount', 'dueDate'],
  bank_statement: ['amount', 'date'],
  upi_export: ['amount', 'date'],
  manual_payment: ['amount', 'date'],
}

const TH = 'text-[10px] uppercase tracking-wider text-muted-foreground font-medium'

export function ImportsView() {
  const [history, setHistory] = useState<ImportRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [wizardType, setWizardType] = useState<ImportType | null>(null)

  const load = useCallback(() => {
    setLoading(true); setError(null)
    api<ImportRecord[]>('/api/imports')
      .then(setHistory).catch(e => setError(e.message)).finally(() => setLoading(false))
  }, [])

  useEffect(() => { load() }, [load])

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Import Centre</h1>
          <p className="text-xs text-muted-foreground mt-0.5">Bulk-import students, fees, bank &amp; UPI payments. Every import is audited and rollbackable.</p>
        </div>
        <Button variant="outline" size="sm" onClick={load} className="h-8 text-xs gap-1.5">
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </Button>
      </div>

      {/* Import type cards — flat bordered panels */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {IMPORT_CARDS.map(card => (
          <ImportCard key={card.type} card={card} onStart={() => setWizardType(card.type as ImportType)} />
        ))}
      </div>

      {/* Import history */}
      <ImportHistory history={history} loading={loading} error={error} onRetry={load} onChanged={load} />

      {/* Wizard */}
      <ImportWizard type={wizardType} onClose={() => setWizardType(null)} onDone={load} />
    </div>
  )
}

// ───────────────────────── Import Card ─────────────────────────

function ImportCard({ card, onStart }: {
  card: { type: ImportTypeOrScreenshot; title: string; description: string; icon: React.ComponentType<{ className?: string }> }
  onStart: () => void
}) {
  const isScreenshot = card.type === 'screenshots'
  return (
    <div className="rounded-lg border bg-card px-4 py-3.5 flex flex-col gap-3 hover:bg-muted/30 transition-colors">
      <div className="flex items-start gap-3">
        <div className="rounded-md bg-muted p-2 text-emerald-600 shrink-0">
          <card.icon className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-medium">{card.title}</h3>
          <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{card.description}</p>
        </div>
      </div>
      <div className="mt-auto">
        {isScreenshot ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <div>
                <Button disabled variant="outline" size="sm" className="w-full h-8 text-xs gap-1.5 pointer-events-none">
                  <Upload className="h-3.5 w-3.5" /> Start import
                </Button>
              </div>
            </TooltipTrigger>
            <TooltipContent>Use Reconciliation → screenshot upload</TooltipContent>
          </Tooltip>
        ) : (
          <Button variant="outline" size="sm" className="w-full h-8 text-xs gap-1.5" onClick={onStart}>
            <Upload className="h-3.5 w-3.5" /> Start import
          </Button>
        )}
      </div>
    </div>
  )
}

// ───────────────────────── Import History ─────────────────────────

function ImportHistory({ history, loading, error, onRetry, onChanged }: {
  history: ImportRecord[]
  loading: boolean
  error: string | null
  onRetry: () => void
  onChanged: () => void
}) {
  return (
    <div className="rounded-lg border bg-card">
      <div className="px-4 py-3 border-b">
        <h2 className="text-sm font-medium flex items-center gap-2">
          <FileSpreadsheet className="h-4 w-4" /> Import History
        </h2>
        <p className="text-[11px] text-muted-foreground mt-0.5">Past 50 imports. Committed bank/UPI/manual imports can be rolled back (deletes only unmatched entries).</p>
      </div>
      {loading && history.length === 0 ? (
        <LoadingState rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={onRetry} />
      ) : history.length === 0 ? (
        <EmptyState icon={Upload} title="No imports yet" description="Run your first import from the cards above." />
      ) : (
        <div className="max-h-[640px] overflow-auto custom-scroll">
          <Table>
            <TableHeader className="sticky top-0 bg-card z-10 border-b">
              <TableRow className="hover:bg-transparent">
                <TableHead className={cn(TH, 'w-10')}></TableHead>
                <TableHead className={TH}>Type</TableHead>
                <TableHead className={TH}>File</TableHead>
                <TableHead className={TH}>Status</TableHead>
                <TableHead className={cn(TH, 'text-right')}>Rows</TableHead>
                <TableHead className={cn(TH, 'text-right')}>Committed</TableHead>
                <TableHead className={cn(TH, 'text-right')}>Errors</TableHead>
                <TableHead className={TH}>Created</TableHead>
                <TableHead className={cn(TH, 'text-right')}>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {history.map(imp => <HistoryRow key={imp.id} imp={imp} onChanged={onChanged} />)}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )
}

function HistoryRow({ imp, onChanged }: { imp: ImportRecord; onChanged: () => void }) {
  const [expanded, setExpanded] = useState(false)
  const [detail, setDetail] = useState<ImportDetail | null>(null)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [rollbackOpen, setRollbackOpen] = useState(false)
  const [rollingBack, setRollingBack] = useState(false)

  const toggleExpand = async () => {
    if (!expanded && !detail) {
      setLoadingDetail(true)
      try {
        const d = await api<ImportDetail>(`/api/imports/${imp.id}`)
        setDetail(d)
      } catch (e) { toast.error((e as Error).message) }
      finally { setLoadingDetail(false) }
    }
    setExpanded(!expanded)
  }

  const rollback = async () => {
    setRollingBack(true)
    try {
      await api(`/api/imports/${imp.id}`, { method: 'DELETE' })
      toast.success('Import rolled back')
      setRollbackOpen(false)
      onChanged()
    } catch (e) { toast.error((e as Error).message) }
    finally { setRollingBack(false) }
  }

  const canRollback = imp.rollbackable && imp.status === 'committed'

  return (
    <>
      <TableRow className="hover:bg-muted/30 transition-colors">
        <TableCell>
          <Button variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={toggleExpand} aria-label="Toggle rows">
            {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </Button>
        </TableCell>
        <TableCell className="text-[13px] font-medium capitalize">{imp.type.replace(/_/g, ' ')}</TableCell>
        <TableCell className="text-[13px] text-muted-foreground truncate max-w-[180px] font-mono">{imp.fileName || '—'}</TableCell>
        <TableCell><StatusBadge status={imp.status} size="sm" /></TableCell>
        <TableCell className="text-[13px] text-right tabular-nums">{imp.totalRows}</TableCell>
        <TableCell className="text-[13px] text-right tabular-nums">
          <span className={imp.committedRows > 0 ? 'text-emerald-700 font-medium' : 'text-muted-foreground'}>{imp.committedRows}</span>
        </TableCell>
        <TableCell className="text-[13px] text-right tabular-nums">
          <span className={imp.errorRows > 0 ? 'text-red-700 font-medium' : 'text-muted-foreground'}>{imp.errorRows}</span>
        </TableCell>
        <TableCell className="text-xs text-muted-foreground whitespace-nowrap tabular-nums">{fmtDateTime(imp.createdAt)}</TableCell>
        <TableCell className="text-right">
          {canRollback ? (
            <Button variant="outline" size="sm" className="h-7 text-xs gap-1 text-red-700 hover:text-red-700" onClick={() => setRollbackOpen(true)}>
              <RefreshCw className="h-3 w-3" /> Rollback
            </Button>
          ) : <span className="text-xs text-muted-foreground">—</span>}
        </TableCell>
      </TableRow>
      {expanded && (
        <TableRow className="hover:bg-transparent">
          <TableCell colSpan={9} className="bg-muted/20 p-3 border-t-0">
            {loadingDetail ? <LoadingState rows={2} /> :
             detail ? <RowDetail detail={detail} /> :
             <p className="text-xs text-muted-foreground">No detail available.</p>}
          </TableCell>
        </TableRow>
      )}
      <AlertDialog open={rollbackOpen} onOpenChange={setRollbackOpen}>
        <AlertDialogContent className="p-0 gap-0 max-w-md">
          <AlertDialogHeader className="px-5 py-4 border-b">
            <AlertDialogTitle className="flex items-center gap-2 text-sm font-semibold">
              <RefreshCw className="h-4 w-4 text-red-600" /> Rollback this import?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs leading-relaxed">
              This will reverse unconfirmed entries created by this import (unmatched payments with matching UTR/reference). Confirmed/matched payments are preserved. The import will be marked as rolled_back. This action is audited.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="px-5 py-3 border-t flex items-center justify-end gap-2 bg-muted/20">
            <AlertDialogCancel disabled={rollingBack} className="h-8 text-xs">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700 text-white h-8 text-xs gap-1.5"
              onClick={(e) => { e.preventDefault(); rollback() }}
              disabled={rollingBack}
            >
              {rollingBack ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Rolling back…</> : 'Rollback import'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function RowDetail({ detail }: { detail: ImportDetail }) {
  if (detail.rows.length === 0) {
    return <p className="text-xs text-muted-foreground">No rows recorded.</p>
  }
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
        <span>Total rows: <b className="text-foreground tabular-nums">{detail.totalRows}</b></span>
        <span>·</span>
        <span>Committed: <b className="text-emerald-700 tabular-nums">{detail.committedRows}</b></span>
        <span>·</span>
        <span>Errors: <b className="text-red-700 tabular-nums">{detail.errorRows}</b></span>
      </div>
      <ScrollArea className="max-h-72">
        <div className="space-y-1.5 pr-2">
          {detail.rows.map(r => {
            let raw: Record<string, unknown> = {}
            let mapped: Record<string, unknown> = {}
            let errs: string[] = []
            try { raw = JSON.parse(r.rawData) } catch { /* noop */ }
            try { mapped = JSON.parse(r.mappedData || '{}') } catch { /* noop */ }
            try { errs = JSON.parse(r.errors || '[]') } catch { /* noop */ }
            const isError = r.status === 'error' || errs.length > 0
            const displayObj = Object.keys(mapped).length > 0 ? mapped : raw
            return (
              <div key={r.id} className={cn('rounded-md border p-2 text-xs', isError ? 'border-red-200 bg-red-50/50' : 'border-border bg-card')}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-muted-foreground tabular-nums">#{r.rowIndex + 1}</span>
                  <div className="flex items-center gap-1.5">
                    {r.status === 'committed' && <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px] px-1.5 py-0 h-5">committed</Badge>}
                    {r.status === 'valid' && <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200 text-[10px] px-1.5 py-0 h-5">valid</Badge>}
                    {isError && <Badge variant="outline" className="bg-red-50 text-red-700 border-red-200 text-[10px] px-1.5 py-0 h-5">error</Badge>}
                    {r.status === 'pending' && <Badge variant="outline" className="bg-slate-100 text-slate-600 border-slate-200 text-[10px] px-1.5 py-0 h-5">pending</Badge>}
                  </div>
                </div>
                <div className="mt-1 grid grid-cols-2 md:grid-cols-3 gap-x-3 gap-y-0.5">
                  {Object.entries(displayObj).map(([k, v]) => (
                    <div key={k} className="truncate">
                      <span className="text-muted-foreground">{k}:</span>{' '}
                      <span className="font-medium">{String(v)}</span>
                    </div>
                  ))}
                </div>
                {errs.length > 0 && (
                  <div className="mt-1.5 flex items-start gap-1 text-red-700">
                    <AlertTriangle className="h-3 w-3 mt-0.5 shrink-0" />
                    <span>{errs.join('; ')}</span>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </ScrollArea>
    </div>
  )
}

// ───────────────────────── Import Wizard ─────────────────────────

function ImportWizard({ type, onClose, onDone }: {
  type: ImportType | null
  onClose: () => void
  onDone: () => void
}) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1)
  const [csvText, setCsvText] = useState('')
  const [manual, setManual] = useState({ amount: '', date: '', payerName: '', payerPhone: '', utr: '', reference: '' })
  const [mapping, setMapping] = useState<Record<string, string>>({})
  const [importId, setImportId] = useState<string | null>(null)
  const [importRecord, setImportRecord] = useState<ImportDetail | null>(null)
  const [validating, setValidating] = useState(false)
  const [committing, setCommitting] = useState(false)
  const [commitResult, setCommitResult] = useState<number | null>(null)
  const [fileName, setFileName] = useState('')

  // Reset state when wizard opens with a (new) type
  useEffect(() => {
    if (type) {
      setStep(1)
      setCsvText('')
      setManual({ amount: '', date: '', payerName: '', payerPhone: '', utr: '', reference: '' })
      setMapping({})
      setImportId(null)
      setImportRecord(null)
      setCommitResult(null)
      setFileName(`${type}_${new Date().toISOString().slice(0, 10)}.csv`)
    }
  }, [type])

  const parsed = useMemo<{ headers: string[]; rows: Record<string, string>[] }>(() => {
    if (!csvText.trim()) return { headers: [], rows: [] }
    return parseCsv(csvText)
  }, [csvText])

  // Auto-init mapping when CSV is parsed (heuristic: exact header match → system field)
  useEffect(() => {
    if (!type || parsed.headers.length === 0) return
    const sys = SYSTEM_FIELDS[type]
    const auto: Record<string, string> = {}
    for (const h of parsed.headers) {
      const lower = h.toLowerCase()
      const match = sys.find(f => f.toLowerCase() === lower)
      if (match) auto[h] = match
    }
    setMapping(auto)
  }, [parsed, type])

  if (!type) return null

  const isManual = type === 'manual_payment'

  const loadSample = () => {
    if (isManual) {
      setManual({
        amount: '15000',
        date: new Date().toISOString().slice(0, 10),
        payerName: 'Demo Student 1',
        payerPhone: '9876543210',
        utr: 'DEMO-UTR-' + Math.floor(Math.random() * 1000000),
        reference: 'MANUAL-' + Math.floor(Math.random() * 1000),
      })
    } else {
      setCsvText(sampleCsv(type))
    }
  }

  const buildRows = (): Record<string, unknown>[] => {
    if (isManual) return [{ ...manual }]
    return parsed.rows as Record<string, unknown>[]
  }

  const doValidate = async () => {
    const rows = buildRows()
    if (rows.length === 0) { toast.error('No rows to import'); return }
    setValidating(true)
    try {
      const payload: Record<string, unknown> = { type, fileName, phase: 'preview', rows }
      if (!isManual) payload.mapping = mapping
      const res = await api<ImportDetail>('/api/imports', { method: 'POST', body: JSON.stringify(payload) })
      setImportRecord(res)
      setImportId(res.id)
      setStep(3)
    } catch (e) { toast.error((e as Error).message) }
    finally { setValidating(false) }
  }

  const doCommit = async () => {
    if (!importId) return
    setCommitting(true)
    try {
      const res = await api<{ committed: number }>('/api/imports', {
        method: 'POST', body: JSON.stringify({ phase: 'commit', importId }),
      })
      setCommitResult(res.committed)
      setStep(4)
      toast.success(`Import committed — ${res.committed} row${res.committed === 1 ? '' : 's'} written`)
      onDone()
    } catch (e) { toast.error((e as Error).message) }
    finally { setCommitting(false) }
  }

  const close = () => onClose()

  const mappingValid = (() => {
    const req = REQUIRED_FIELDS[type]
    return req.every(f => Object.values(mapping).includes(f))
  })()

  const manualValid = !!manual.amount && Number(manual.amount) > 0 && !!manual.date

  const validCount = importRecord ? importRecord.totalRows - importRecord.errorRows : 0

  const STEP_LABELS = ['Paste data', 'Map columns', 'Validate', 'Commit']

  return (
    <Dialog open={!!type} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-w-3xl max-h-[90vh] p-0 gap-0 flex flex-col">
        {/* Header — flat with bottom border */}
        <div className="px-5 py-4 border-b">
          <DialogTitle className="flex items-center gap-2 text-sm font-semibold">
            <Wand2 className="h-4 w-4" /> Import wizard — <span className="capitalize">{type.replace(/_/g, ' ')}</span>
          </DialogTitle>
          <DialogDescription className="text-xs mt-1">
            Step {step} of 4 — {STEP_LABELS[step - 1]}
          </DialogDescription>

          {/* Stepper — clean segmented indicator */}
          <div className="flex items-center gap-1 mt-3">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="flex-1 flex items-center gap-1">
                <div
                  className={cn(
                    'h-1 flex-1 rounded-full transition-colors',
                    n < step ? 'bg-emerald-500' : n === step ? 'bg-foreground' : 'bg-muted'
                  )}
                />
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between mt-1.5">
            {STEP_LABELS.map((label, i) => (
              <span
                key={label}
                className={cn(
                  'text-[10px] uppercase tracking-wide',
                  i + 1 <= step ? 'text-foreground font-medium' : 'text-muted-foreground'
                )}
              >
                {label}
              </span>
            ))}
          </div>
        </div>

        {/* Body — scrollable */}
        <div className="flex-1 min-h-0 overflow-auto px-5 py-4">
          {step === 1 && (
            <Step1Paste
              type={type}
              csvText={csvText}
              setCsvText={setCsvText}
              manual={manual}
              setManual={setManual}
              parsed={parsed}
              onLoadSample={loadSample}
              fileName={fileName}
              setFileName={setFileName}
            />
          )}
          {step === 2 && !isManual && (
            <Step2Map
              headers={parsed.headers}
              mapping={mapping}
              setMapping={setMapping}
              systemFields={SYSTEM_FIELDS[type]}
              requiredFields={REQUIRED_FIELDS[type]}
            />
          )}
          {step === 2 && isManual && (
            <div className="text-xs text-muted-foreground text-center py-12">
              Column mapping is not required for manual entries — proceeding straight to validation.
            </div>
          )}
          {step === 3 && importRecord && <Step3Validate importRecord={importRecord} />}
          {step === 4 && commitResult !== null && <Step4Commit committed={commitResult} type={type} />}
        </div>

        {/* Footer — flat with top border */}
        <DialogFooter className="border-t px-5 py-3 bg-muted/20">
          <DialogClose asChild><Button variant="outline" size="sm" className="h-8 text-xs">Close</Button></DialogClose>
          {step === 1 && (
            <Button
              size="sm"
              onClick={() => isManual
                ? (manualValid ? doValidate() : toast.error('Enter amount and date'))
                : (parsed.rows.length > 0 ? setStep(2) : toast.error('Paste CSV with at least one data row'))}
              className="h-8 text-xs gap-1.5"
              disabled={validating}
            >
              {isManual && validating
                ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Validating…</>
                : <>Next <ArrowRight className="h-3.5 w-3.5" /></>}
            </Button>
          )}
          {step === 2 && !isManual && (
            <>
              <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => setStep(1)}>Back</Button>
              <Button size="sm" onClick={() => mappingValid ? doValidate() : toast.error(`Map required fields: ${REQUIRED_FIELDS[type].join(', ')}`)} disabled={validating} className="h-8 text-xs gap-1.5">
                {validating ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Validating…</> : <>Validate <ArrowRight className="h-3.5 w-3.5" /></>}
              </Button>
            </>
          )}
          {step === 2 && isManual && (
            <Button size="sm" onClick={() => doValidate()} disabled={validating} className="h-8 text-xs gap-1.5">
              {validating ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Validating…</> : <>Validate <ArrowRight className="h-3.5 w-3.5" /></>}
            </Button>
          )}
          {step === 3 && (
            <>
              <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => setStep(isManual ? 1 : 2)}>Back</Button>
              <Button size="sm" onClick={() => doCommit()} disabled={committing} className="h-8 text-xs gap-1.5">
                {committing
                  ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Committing…</>
                  : <>Commit (<span className="tabular-nums">{validCount}</span> valid row{validCount === 1 ? '' : 's'})</>}
              </Button>
            </>
          )}
          {step === 4 && <Button size="sm" className="h-8 text-xs" onClick={close}>Done</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Step1Paste({ type, csvText, setCsvText, manual, setManual, parsed, onLoadSample, fileName, setFileName }: {
  type: ImportType
  csvText: string
  setCsvText: (s: string) => void
  manual: { amount: string; date: string; payerName: string; payerPhone: string; utr: string; reference: string }
  setManual: (m: { amount: string; date: string; payerName: string; payerPhone: string; utr: string; reference: string }) => void
  parsed: { headers: string[]; rows: Record<string, string>[] }
  onLoadSample: () => void
  fileName: string
  setFileName: (s: string) => void
}) {
  const isManual = type === 'manual_payment'
  const [showPaste, setShowPaste] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleFile = (file: File) => {
    const isCsv = file.name.toLowerCase().endsWith('.csv') || file.type === 'text/csv'
    const isXlsx = file.name.toLowerCase().endsWith('.xlsx') || file.name.toLowerCase().endsWith('.xls')
    if (!isCsv && !isXlsx) {
      toast.error('Please upload a .csv or .xlsx file')
      return
    }
    if (isXlsx) {
      toast.error('XLSX is not supported yet. Please save as CSV from Excel and re-upload.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const text = String(reader.result || '')
      setCsvText(text)
      setUploadedFileName(file.name)
      setFileName(file.name)
      toast.success(`Loaded ${file.name}`)
    }
    reader.onerror = () => toast.error('Failed to read file')
    reader.readAsText(file)
  }

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    const file = e.dataTransfer.files?.[0]
    if (file) handleFile(file)
  }

  const onFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) handleFile(file)
    // Reset input value so the same file can be re-selected
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">
          {isManual
            ? 'Enter the payment details below. This will create one unmatched payment (audited).'
            : 'Upload your CSV file below. First row should be the column headers.'}
        </p>
        <Button variant="outline" size="sm" className="h-7 text-xs gap-1.5" onClick={onLoadSample}>
          <Wand2 className="h-3 w-3" /> Demo data
        </Button>
      </div>

      {isManual ? (
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Amount (₹) *</Label>
            <Input type="number" className="h-8 text-sm tabular-nums" value={manual.amount} onChange={(e) => setManual({ ...manual, amount: e.target.value })} placeholder="15000" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Date *</Label>
            <Input type="date" className="h-8 text-xs" value={manual.date} onChange={(e) => setManual({ ...manual, date: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Payer name</Label>
            <Input className="h-8 text-sm" value={manual.payerName} onChange={(e) => setManual({ ...manual, payerName: e.target.value })} placeholder="Demo Student 1" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Payer phone</Label>
            <Input className="h-8 text-sm tabular-nums" value={manual.payerPhone} onChange={(e) => setManual({ ...manual, payerPhone: e.target.value })} placeholder="9876543210" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">UTR</Label>
            <Input className="h-8 font-mono text-xs" value={manual.utr} onChange={(e) => setManual({ ...manual, utr: e.target.value })} placeholder="UTR…" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Reference</Label>
            <Input className="h-8 font-mono text-xs" value={manual.reference} onChange={(e) => setManual({ ...manual, reference: e.target.value })} placeholder="REF…" />
          </div>
        </div>
      ) : (
        <>
          {/* Primary: file upload dropzone */}
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
            className={cn(
              'rounded-lg border-2 border-dashed transition-colors px-4 py-6 text-center cursor-pointer',
              dragOver ? 'border-primary bg-primary/5' : 'border-muted-foreground/30 hover:border-muted-foreground/50 hover:bg-muted/30',
            )}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInputRef.current?.click() } }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx"
              className="hidden"
              onChange={onFileInput}
            />
            <div className="flex flex-col items-center gap-1.5">
              <div className={cn('rounded-md p-2.5', dragOver ? 'bg-primary/10 text-primary' : 'bg-muted text-emerald-600')}>
                <FileUp className="h-5 w-5" />
              </div>
              <p className="text-sm font-medium">
                {uploadedFileName ? uploadedFileName : 'Drop CSV file here or click to browse'}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {uploadedFileName
                  ? `${parsed.rows.length} row${parsed.rows.length === 1 ? '' : 's'} parsed · click to replace`
                  : 'Accepts .csv (XLSX not supported yet — save as CSV first)'}
              </p>
            </div>
          </div>

          {/* Secondary: paste CSV data (expandable) */}
          <div className="text-center">
            <button
              type="button"
              onClick={() => setShowPaste(s => !s)}
              className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground underline-offset-2 hover:underline"
            >
              <ClipboardPaste className="h-3 w-3" />
              {showPaste ? 'Hide paste box' : 'Or paste CSV data'}
            </button>
          </div>
          {showPaste && (
            <Textarea
              placeholder={'studentCode,name,phone,batchId\nDEMO001,Demo Student 1,9876543210,BATCH-A'}
              className="font-mono text-xs min-h-[140px]"
              value={csvText}
              onChange={(e) => { setCsvText(e.target.value); setUploadedFileName(null) }}
            />
          )}

          {/* Spreadsheet grid preview */}
          {parsed.headers.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <FileSpreadsheet className="h-3 w-3" /> Spreadsheet preview
                </p>
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  {parsed.rows.length} row{parsed.rows.length === 1 ? '' : 's'} · showing first {Math.min(8, parsed.rows.length)}
                </p>
              </div>
              <div className="rounded-md border max-h-72 overflow-auto custom-scroll">
                <Table>
                  <TableHeader className="sticky top-0 bg-muted z-10 border-b">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium w-10 text-right bg-muted">#</TableHead>
                      {parsed.headers.map(h => <TableHead key={h} className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium bg-muted">{h}</TableHead>)}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {parsed.rows.slice(0, 8).map((r, i) => (
                      <TableRow key={i} className="hover:bg-muted/30">
                        <TableCell className="text-[11px] font-mono text-muted-foreground text-right tabular-nums">{i + 1}</TableCell>
                        {parsed.headers.map(h => <TableCell key={h} className="text-xs font-mono px-3 py-2">{r[h] || '—'}</TableCell>)}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {uploadedFileName && (
                <p className="text-[11px] text-muted-foreground mt-1.5 flex items-center gap-1">
                  <FileText className="h-3 w-3" /> Source: <span className="font-mono">{uploadedFileName || fileName}</span>
                </p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}

function Step2Map({ headers, mapping, setMapping, systemFields, requiredFields }: {
  headers: string[]
  mapping: Record<string, string>
  setMapping: (m: Record<string, string>) => void
  systemFields: string[]
  requiredFields: string[]
}) {
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        For each source column, pick the system field it maps to. Required fields: <b className="text-foreground">{requiredFields.join(', ')}</b>.
      </p>
      {headers.length === 0 ? (
        <p className="text-xs text-muted-foreground text-center py-6">No columns detected — go back and paste CSV data.</p>
      ) : (
        <div className="space-y-2">
          {headers.map(h => {
            const mapped = mapping[h] || ''
            const isRequired = requiredFields.includes(mapped)
            return (
              <div key={h} className="grid grid-cols-2 gap-2 items-center">
                <div className="rounded-md border bg-muted/30 px-2.5 py-1.5 text-xs font-mono truncate flex items-center gap-1.5">
                  {h}
                  {mapped && isRequired && <CheckCircle2 className="h-3 w-3 text-emerald-600 shrink-0" />}
                </div>
                <Select
                  value={mapped || '__none__'}
                  onValueChange={(v) => setMapping({ ...mapping, [h]: v === '__none__' ? '' : v })}
                >
                  <SelectTrigger className="h-8 text-xs" aria-label="(skip)"><SelectValue placeholder="(skip)" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">(skip)</SelectItem>
                    {systemFields.map(f => <SelectItem key={f} value={f}>{f}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Step3Validate({ importRecord }: { importRecord: ImportDetail }) {
  const allRows = importRecord.rows || []
  const validCount = importRecord.totalRows - importRecord.errorRows

  // Pre-parse row data for display (capped at 50 rows for performance)
  const visibleRows = useMemo(() => allRows.slice(0, 50).map(r => {
    let errs: string[] = []
    let raw: Record<string, unknown> = {}
    let mapped: Record<string, unknown> = {}
    try { errs = JSON.parse(r.errors || '[]') } catch { /* noop */ }
    try { raw = JSON.parse(r.rawData) } catch { /* noop */ }
    try { mapped = JSON.parse(r.mappedData || '{}') } catch { /* noop */ }
    return { r, errs, raw, mapped }
  }), [allRows])

  return (
    <div className="space-y-3">
      {/* Summary tiles */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-md border bg-card p-3">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Total rows</p>
          <p className="text-xl font-semibold tabular-nums mt-0.5">{importRecord.totalRows}</p>
        </div>
        <div className="rounded-md border border-emerald-200 bg-emerald-50/50 p-3">
          <p className="text-[10px] uppercase tracking-wide text-emerald-700">Valid</p>
          <p className="text-xl font-semibold tabular-nums text-emerald-700 mt-0.5">{validCount}</p>
        </div>
        <div className="rounded-md border border-red-200 bg-red-50/50 p-3">
          <p className="text-[10px] uppercase tracking-wide text-red-700">Errors</p>
          <p className="text-xl font-semibold tabular-nums text-red-700 mt-0.5">{importRecord.errorRows}</p>
        </div>
      </div>

      {/* Textual summary line */}
      <div className="rounded-md border bg-muted/30 px-3 py-2 text-xs flex items-center gap-2 flex-wrap">
        <span className="font-medium tabular-nums">{importRecord.totalRows} rows</span>
        <span className="text-muted-foreground">·</span>
        <span className="text-emerald-700 font-medium tabular-nums">{validCount} valid</span>
        <span className="text-muted-foreground">·</span>
        <span className="text-red-700 font-medium tabular-nums">{importRecord.errorRows} error{importRecord.errorRows === 1 ? '' : 's'}</span>
        {importRecord.errorRows > 0 && (
          <>
            <span className="text-muted-foreground ml-auto text-[11px]">Error rows will be skipped on commit.</span>
          </>
        )}
      </div>

      {importRecord.errorRows === 0 && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50/40 p-2.5 text-xs text-emerald-800 flex items-center gap-1.5">
          <CheckCircle2 className="h-3.5 w-3.5" />
          <span>All rows passed validation. Ready to commit.</span>
        </div>
      )}

      {/* Row-level validation panel — show every row with OK/Error status */}
      <div>
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1.5 flex items-center justify-between">
          <span>Row-level validation</span>
          {allRows.length > visibleRows.length && (
            <span className="text-[11px] normal-case tracking-normal">showing first {visibleRows.length} of {allRows.length}</span>
          )}
        </p>
        <ScrollArea className="max-h-72">
          <div className="space-y-1 pr-2">
            {visibleRows.map(({ r, errs, raw, mapped }) => {
              const isError = r.status === 'error' || errs.length > 0
              const displayObj = Object.keys(mapped).length > 0 ? mapped : raw
              const preview = Object.values(displayObj).slice(0, 4).map(v => String(v)).join(' · ')
              return (
                <div
                  key={r.id}
                  className={cn(
                    'rounded-md border p-2 text-xs flex items-start gap-2',
                    isError ? 'border-red-200 bg-red-50/50' : 'border-emerald-200 bg-emerald-50/30',
                  )}
                >
                  <div className="shrink-0 flex items-center gap-1.5 min-w-[70px]">
                    <span className="font-mono text-[11px] text-muted-foreground tabular-nums">#{r.rowIndex + 1}</span>
                    {isError ? (
                      <span className="inline-flex items-center gap-0.5 text-red-700 text-[11px] font-medium">
                        <XCircle className="h-3 w-3" /> Error
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-0.5 text-emerald-700 text-[11px] font-medium">
                        <CheckCircle2 className="h-3 w-3" /> OK
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-muted-foreground truncate font-mono text-[11px]">{preview || '(empty row)'}</p>
                    {isError && errs.length > 0 && (
                      <p className="text-red-700 mt-0.5 text-[11px]">{errs.join('; ')}</p>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </ScrollArea>
      </div>
    </div>
  )
}

function Step4Commit({ committed, type }: { committed: number; type: ImportType }) {
  return (
    <div className="py-8 text-center space-y-3">
      <div className="mx-auto rounded-md bg-emerald-50 p-3 w-fit border border-emerald-200">
        <CheckCircle2 className="h-8 w-8 text-emerald-600" />
      </div>
      <div>
        <h3 className="text-sm font-semibold">Import committed</h3>
        <p className="text-xs text-muted-foreground mt-1">
          <span className="tabular-nums font-medium text-foreground">{committed}</span> row{committed === 1 ? '' : 's'} written successfully for <span className="capitalize font-medium text-foreground">{type.replace(/_/g, ' ')}</span>.
        </p>
      </div>
      <p className="text-[11px] text-muted-foreground">History has been refreshed. You can rollback this import from the history table if needed.</p>
    </div>
  )
}

// ───────────────────────── Helpers ─────────────────────────

/** Minimal CSV parser: handles quoted fields with embedded commas and "" escapes. */
function parseCsv(text: string): { headers: string[]; rows: Record<string, string>[] } {
  const lines = text.replace(/\r/g, '').split('\n').filter(l => l.trim().length > 0)
  if (lines.length === 0) return { headers: [], rows: [] }
  const parseLine = (line: string): string[] => {
    const out: string[] = []
    let cur = ''
    let inQuotes = false
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') { cur += '"'; i++ }
        else inQuotes = !inQuotes
      } else if (ch === ',' && !inQuotes) {
        out.push(cur); cur = ''
      } else cur += ch
    }
    out.push(cur)
    return out.map(s => s.trim())
  }
  const headers = parseLine(lines[0])
  const rows = lines.slice(1).map(line => {
    const cells = parseLine(line)
    const obj: Record<string, string> = {}
    headers.forEach((h, i) => { obj[h] = cells[i] ?? '' })
    return obj
  })
  return { headers, rows }
}

/** Generate realistic fictional demo CSV per import type. Uses "Demo Student N" / "Demo Parent N". */
function sampleCsv(type: ImportType): string {
  const today = new Date()
  const fmt = (d: Date) => d.toISOString().slice(0, 10)
  const offset = (days: number) => { const d = new Date(today); d.setDate(d.getDate() + days); return fmt(d) }

  if (type === 'students') {
    return [
      'studentCode,name,phone,batchId',
      'DEMO001,Demo Student 1,9876543210,BATCH-A',
      'DEMO002,Demo Student 2,9876543211,BATCH-A',
      'DEMO003,Demo Student 3,9876543212,BATCH-B',
      'DEMO004,Demo Student 4,9876543213,BATCH-B',
      'DEMO005,Demo Student 5,9876543214,BATCH-C',
    ].join('\n')
  }
  if (type === 'fee_ledger') {
    return [
      'studentId,description,amount,dueDate',
      'DEMO001,Tuition Fee Q1,15000,' + offset(-2),
      'DEMO002,Tuition Fee Q1,15000,' + offset(-2),
      'DEMO003,Lab Fee,3000,' + offset(3),
      'DEMO004,Tuition Fee Q1,15000,' + offset(-2),
      'DEMO005,Exam Fee,1200,' + offset(7),
    ].join('\n')
  }
  if (type === 'bank_statement') {
    return [
      'date,amount,payerName,utr,reference',
      `${offset(-3)},15000,Demo Parent 1,UTR123456789,NEFT-0001`,
      `${offset(-2)},15000,Demo Parent 2,UTR223456789,NEFT-0002`,
      `${offset(-1)},3000,Demo Student 3,UTR323456789,UPI-0003`,
      `${offset(0)},15000,Demo Parent 4,UTR423456789,NEFT-0004`,
      `${offset(0)},1200,Demo Student 5,UTR523456789,UPI-0005`,
    ].join('\n')
  }
  // upi_export
  return [
    'date,amount,payerName,utr,reference',
    `${offset(-2)},15000,Demo Student 1,UPI-884721,GPAY-A1`,
    `${offset(-1)},5000,Demo Parent 2,UPI-884722,PHONEPE-B2`,
    `${offset(0)},3000,Demo Student 3,UPI-884723,GPAY-C3`,
    `${offset(0)},7500,Demo Parent 4,UPI-884724,PAYTM-D4`,
    `${offset(0)},1200,Demo Student 5,UPI-884725,GPAY-E5`,
  ].join('\n')
}
