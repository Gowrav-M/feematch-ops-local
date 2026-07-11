'use client'
import { useEffect, useState, useCallback } from 'react'
import { api, inr, fmtDate, fmtDateTime } from '@/lib/api'
import { StatusBadge } from '@/components/shared/status-badge'
import { ConfidencePill } from '@/components/shared/confidence-meter'
import { EmptyState, LoadingState, ErrorState } from '@/components/shared/states'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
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
  Search, RefreshCw, Eye, CreditCard, CheckCircle2, AlertTriangle,
  FileWarning, Image as ImageIcon, Hash, Banknote, Landmark, Smartphone,
  Wallet, ShieldCheck,
} from 'lucide-react'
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
  const [filters, setFilters] = useState({ status: 'all', source: 'all', search: '' })
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const load = useCallback(() => {
    setLoading(true); setError(null)
    const params = new URLSearchParams()
    params.set('status', filters.status)
    params.set('source', filters.source)
    if (filters.search) params.set('search', filters.search)
    api<Payment[]>(`/api/payments?${params.toString()}`)
      .then(setPayments)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [filters])

   
  useEffect(() => { load() }, [load])

  const counts = {
    unmatched: payments.filter((p) => p.status === 'unmatched').length,
    matched: payments.filter((p) => p.status === 'matched' || p.status === 'split').length,
    unresolved: payments.filter((p) => p.status === 'unresolved').length,
    duplicate: payments.filter((p) => p.status === 'duplicate').length,
    refund: payments.filter((p) => p.status === 'refund').length,
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Payments</h1>
          <p className="text-sm text-muted-foreground">
            All incoming payments across bank, UPI, gateway and manual entry.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={load} className="gap-2 self-start sm:self-auto">
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </Button>
      </div>

      {/* Filter bar */}
      <Card>
        <CardContent className="p-3">
          <div className="flex flex-col md:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="Search payer, UTR, reference…"
                className="h-9 pl-8 text-sm"
                value={filters.search}
                onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
              />
            </div>
            <Select
              value={filters.status}
              onValueChange={(v) => setFilters((f) => ({ ...f, status: v }))}
            >
              <SelectTrigger className="h-9 md:w-[170px] text-sm w-full">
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
              <SelectTrigger className="h-9 md:w-[160px] text-sm w-full">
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
          </div>
        </CardContent>
      </Card>

      {/* KPI summary chips */}
      <div className="flex flex-wrap gap-2">
        <StatChip label="Unmatched" value={counts.unmatched} color="amber" />
        <StatChip label="Matched" value={counts.matched} color="emerald" />
        <StatChip label="Unresolved" value={counts.unresolved} color="orange" />
        <StatChip label="Duplicate" value={counts.duplicate} color="purple" />
        <StatChip label="Refund" value={counts.refund} color="pink" />
        <StatChip label="Total" value={payments.length} color="slate" />
      </div>

      {/* Table / states */}
      {loading && payments.length === 0 ? (
        <Card><CardContent className="p-4"><LoadingState rows={8} /></CardContent></Card>
      ) : error ? (
        <Card><CardContent className="p-4"><ErrorState message={error} onRetry={load} /></CardContent></Card>
      ) : payments.length === 0 ? (
        <Card>
          <CardContent className="p-4">
            <EmptyState
              icon={CreditCard}
              title="No payments found"
              description="No payments match your filters. Adjust filters or import a bank statement to populate this list."
            />
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="max-h-[calc(100vh-260px)] overflow-auto [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-muted-foreground/30 [&::-webkit-scrollbar-track]:bg-transparent">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40">
                    <TableHead className="min-w-[150px]">Paid At</TableHead>
                    <TableHead className="min-w-[170px]">Payer</TableHead>
                    <TableHead className="min-w-[120px] text-right">Amount (INR)</TableHead>
                    <TableHead className="min-w-[120px]">Source</TableHead>
                    <TableHead className="min-w-[150px]">UTR / Ref</TableHead>
                    <TableHead className="min-w-[120px]">Status</TableHead>
                    <TableHead className="min-w-[180px]">Matched Student</TableHead>
                    <TableHead className="w-[80px] text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payments.map((p) => {
                    const confirmedMatch = p.matches?.find((m) => m.status === 'confirmed')
                    return (
                      <TableRow key={p.id}>
                        <TableCell className="text-sm text-muted-foreground">
                          {fmtDateTime(p.paidAt)}
                        </TableCell>
                        <TableCell>
                          <div className="font-medium truncate max-w-[180px]">
                            {p.payerName || 'Unknown payer'}
                          </div>
                          {p.payerPhone && (
                            <div className="text-xs text-muted-foreground font-mono">{p.payerPhone}</div>
                          )}
                        </TableCell>
                        <TableCell className="text-right font-semibold tabular-nums">
                          {inr(p.amount)}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="capitalize text-xs gap-1">
                            <SourceIcon type={p.source?.type || p.type} />
                            {p.source?.label || p.type}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          <span className="block truncate max-w-[140px]">
                            {p.utr || p.reference || '—'}
                          </span>
                        </TableCell>
                        <TableCell><StatusBadge status={p.status} /></TableCell>
                        <TableCell>
                          {confirmedMatch ? (
                            <div className="text-sm">
                              <div className="font-medium truncate max-w-[170px]">
                                {confirmedMatch.student.name}
                              </div>
                              <div className="text-xs text-muted-foreground font-mono">
                                {confirmedMatch.student.studentCode}
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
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
          </CardContent>
        </Card>
      )}

      {/* Detail sheet */}
      <PaymentDetailSheet paymentId={selectedId} onClose={() => setSelectedId(null)} />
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
    <div className={cn('inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium', colors[color])}>
      <span className="uppercase tracking-wide opacity-70">{label}</span>
      <span className="font-bold tabular-nums">{value}</span>
    </div>
  )
}

function SourceIcon({ type }: { type: string }) {
  const t = type.toLowerCase()
  const cls = 'h-3 w-3'
  if (t === 'bank') return <Landmark className={cls} />
  if (t === 'upi') return <Smartphone className={cls} />
  if (t === 'gateway') return <Wallet className={cls} />
  if (t === 'cash') return <Banknote className={cls} />
  return <Hash className={cls} />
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
      <SheetContent side="right" className="w-full sm:max-w-lg gap-0 flex flex-col">
        <SheetHeader className="p-4 border-b shrink-0">
          <SheetTitle className="text-base flex items-center gap-2">
            <CreditCard className="h-4 w-4" /> Payment Detail
          </SheetTitle>
          <SheetDescription>
            Full record — verify against bank statement before confirming matches.
          </SheetDescription>
        </SheetHeader>
        <div className="flex-1 min-h-0 overflow-y-auto [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-muted-foreground/30 [&::-webkit-scrollbar-track]:bg-transparent">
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
    <div className="space-y-4 p-4">
      {/* Header summary */}
      <div className="rounded-lg border p-3 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-semibold truncate">{p.payerName || 'Unknown payer'}</p>
            <p className="text-xs text-muted-foreground">{fmtDateTime(p.paidAt)}</p>
          </div>
          <StatusBadge status={p.status} />
        </div>
        <p className="text-2xl font-bold tabular-nums">{inr(p.amount)}</p>
      </div>

      {/* All fields */}
      <Section icon={Hash} title="Payment Record">
        <div className="rounded-md border divide-y">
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
                  className="flex items-center justify-between gap-2 rounded border p-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="text-muted-foreground capitalize">{f.field}</p>
                    <p className="font-medium truncate">{f.value}</p>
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
            <p className="text-xs text-muted-foreground">No fields extracted yet.</p>
          )}
        </Section>
      )}

      {/* Fee allocations */}
      {allocations.length > 0 && (
        <Section icon={ShieldCheck} title="Fee Allocations">
          <div className="space-y-1.5">
            {allocations.map((a) => (
              <div key={a.id} className="rounded border p-2 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium truncate">{a.feeInstance.description}</p>
                  <span className="font-semibold tabular-nums">{inr(a.amount)}</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-muted-foreground">
                  <span>Due {fmtDate(a.feeInstance.dueDate)} · {inr(a.feeInstance.amount)}</span>
                  <StatusBadge status={a.feeInstance.status} />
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
              <code className="text-xs text-muted-foreground">{confirmedMatch.student.studentCode}</code>
            </div>
            {confirmedMatch.student.batch && (
              <p className="text-xs text-muted-foreground">Batch: {confirmedMatch.student.batch.name}</p>
            )}
            {confirmedMatch.student.branch && (
              <p className="text-xs text-muted-foreground">Branch: {confirmedMatch.student.branch.name}</p>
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
                  <StatusBadge status={ex.severity} />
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
          <p className="text-sm rounded-md bg-muted p-2.5 whitespace-pre-wrap">{p.notes}</p>
        </Section>
      )}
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
    <div>
      <h4 className="text-xs font-semibold uppercase text-muted-foreground mb-2 flex items-center gap-1.5">
        <Icon className="h-3.5 w-3.5" /> {title}
      </h4>
      {children}
    </div>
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
    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-sm">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={cn('font-medium text-right truncate', mono && 'font-mono text-xs')}>{value}</span>
    </div>
  )
}
