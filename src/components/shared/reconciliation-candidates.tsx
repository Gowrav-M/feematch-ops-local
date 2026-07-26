'use client'
import { useEffect, useState, useCallback } from 'react'
import { api, inr } from '@/lib/api'
import { ConfidenceBandPill } from '@/components/shared/confidence-meter'
import { EmptyState, LoadingState } from '@/components/shared/states'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from '@/components/ui/dialog'
import { toast } from 'sonner'
import {
  CheckCircle2, XCircle, HelpCircle, AlertTriangle, RefreshCw,
  ShieldCheck, ShieldAlert, ChevronRight,
} from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * ReconciliationCandidatesPanel — Checkpoint 4B integration.
 *
 * Fetches candidates from the new /api/reconciliation/generate endpoint and
 * displays them with the new confidence bands (verified/high/medium/low/
 * conflicting), positive evidence, conflicting evidence, and the required
 * confirmation dialog that explicitly states:
 *   "Confirming this match does not allocate the payment."
 *
 * This component is additive — it does NOT replace the existing
 * MatchCandidatesPanel. It can be shown alongside or instead of it.
 */

interface Evidence {
  ruleName: string
  signalCategory: string
  weight: number
  matchedSourceValue: string | null
  studentValue: string | null
  positive: boolean
  explanation: string
}

interface Candidate {
  id: string
  studentId: string
  studentName: string
  studentCode: string
  batchName: string | null
  branchName: string | null
  totalScore: number
  confidenceBand: 'verified' | 'high' | 'medium' | 'low' | 'conflicting'
  rank: number
  requiresReview: boolean
  evidence: Evidence[]
  positiveEvidence: Evidence[]
  conflictingEvidence: Evidence[]
  feeInstanceSuggestion: {
    feeInstanceId: string
    description: string
    outstandingBalance: number
    suggestionType: 'exact_fit' | 'partial_payment' | 'split_payment' | 'surplus_credit' | 'no_open_fee'
    explanation: string
  } | null
}

interface CaseData {
  caseId: string
  candidates: Candidate[]
  status: string
  ruleVersion: string
}

export function ReconciliationCandidatesPanel({ paymentId, onChanged }: {
  paymentId: string
  onChanged: () => void
}) {
  const [caseData, setCaseData] = useState<CaseData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [confirmCandidate, setConfirmCandidate] = useState<Candidate | null>(null)
  const [confirming, setConfirming] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const result = await api<CaseData>(`/api/reconciliation/generate`, {
        method: 'POST',
        body: JSON.stringify({ paymentId }),
      })
      setCaseData(result)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [paymentId])

  useEffect(() => { load() }, [load])

  const handleConfirm = async () => {
    if (!confirmCandidate || !caseData) return
    setConfirming(true)
    try {
      await api(`/api/reconciliation/cases/${caseData.caseId}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ candidateId: confirmCandidate.id }),
      })
      toast.success('Match confirmed', { description: 'Payment matched — allocation is a separate step.' })
      setConfirmCandidate(null)
      onChanged()
      load()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setConfirming(false)
    }
  }

  const handleReject = async (candidate: Candidate) => {
    if (!caseData) return
    try {
      await api(`/api/reconciliation/cases/${caseData.caseId}/reject`, {
        method: 'POST',
        body: JSON.stringify({ candidateId: candidate.id, reason: 'Rejected via reconciliation panel' }),
      })
      toast.success('Candidate rejected')
      load()
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  if (loading) return <div className="rounded-lg border bg-card p-4"><LoadingState rows={3} /></div>
  if (error) return <div className="rounded-lg border bg-card p-4"><EmptyState icon={AlertTriangle} title="Error" description={error} /></div>
  if (!caseData || caseData.candidates.length === 0) {
    return (
      <div className="rounded-lg border bg-card flex items-center justify-center min-h-[200px]">
        <EmptyState icon={HelpCircle} title="No candidates" description="No students match. Try regenerating or keep unresolved." />
      </div>
    )
  }

  return (
    <div className="rounded-lg border bg-card flex flex-col overflow-hidden max-h-[calc(100vh-280px)]">
      <div className="px-3 py-2 border-b flex items-center justify-between">
        <div>
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Reconciliation Candidates</h3>
          <p className="text-[9px] text-muted-foreground mt-0.5">Rule version {caseData.ruleVersion} · deterministic</p>
        </div>
        <Button variant="ghost" size="sm" onClick={load} className="h-6 px-2 text-[10px]">
          <RefreshCw className="h-3 w-3 mr-1" /> Regenerate
        </Button>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-2">
        {caseData.candidates.map((c, idx) => (
          <div key={c.id} className={cn(
            'rounded-md border p-2.5 transition-colors',
            c.confidenceBand === 'verified' && 'border-emerald-300 bg-emerald-50/50',
            c.confidenceBand === 'high' && 'border-emerald-200',
            c.confidenceBand === 'medium' && 'border-amber-200',
            c.confidenceBand === 'low' && 'border-slate-200',
            c.confidenceBand === 'conflicting' && 'border-red-300 bg-red-50/50',
          )}>
            {idx === 0 && (c.confidenceBand === 'verified' || c.confidenceBand === 'high') && (
              <div className="flex items-center gap-1 mb-1.5">
                <Badge className="bg-emerald-700 text-white text-[8px] px-1 py-0 h-3.5 gap-0.5">
                  <CheckCircle2 className="h-2 w-2" /> TOP
                </Badge>
                <span className="text-[8px] text-muted-foreground ml-auto">Click confirm to match</span>
              </div>
            )}
            <div className="flex items-start gap-2">
              <ConfidenceBandPill band={c.confidenceBand} />
              <div className="min-w-0 flex-1">
                <p className="text-[12px] font-semibold truncate">{c.studentName}</p>
                <p className="text-[10px] text-muted-foreground font-mono">{c.studentCode} · {c.branchName || 'no branch'}</p>
                <p className="text-[9px] text-muted-foreground mt-0.5">Score: <b className="text-foreground tabular-nums">{c.totalScore}</b> (rank {c.rank})</p>
              </div>
            </div>
            {/* Positive evidence */}
            {c.positiveEvidence.length > 0 && (
              <div className="mt-1.5 space-y-0.5">
                {c.positiveEvidence.slice(0, 3).map((e, i) => (
                  <div key={i} className="flex items-start gap-1 text-[10px]">
                    <CheckCircle2 className="h-2.5 w-2.5 text-emerald-600 mt-0.5 shrink-0" />
                    <span className="text-muted-foreground"><b className="text-emerald-700">+{e.weight}</b> {e.explanation}</span>
                  </div>
                ))}
              </div>
            )}
            {/* Conflicting evidence */}
            {c.conflictingEvidence.length > 0 && (
              <div className="mt-1 space-y-0.5">
                {c.conflictingEvidence.slice(0, 2).map((e, i) => (
                  <div key={i} className="flex items-start gap-1 text-[10px]">
                    <XCircle className="h-2.5 w-2.5 text-red-600 mt-0.5 shrink-0" />
                    <span className="text-muted-foreground"><b className="text-red-700">{e.weight}</b> {e.explanation}</span>
                  </div>
                ))}
              </div>
            )}
            {/* Fee suggestion */}
            {c.feeInstanceSuggestion && (
              <div className="mt-1.5 text-[9px] text-muted-foreground border-t pt-1">
                <ShieldAlert className="h-2.5 w-2.5 inline mr-1" />
                {c.feeInstanceSuggestion.explanation}
              </div>
            )}
            {/* Actions */}
            <div className="mt-2 flex gap-1">
              <Button
                size="sm"
                className="h-6 text-[10px] px-2"
                onClick={() => setConfirmCandidate(c)}
                disabled={c.confidenceBand === 'conflicting' && !c.requiresReview}
              >
                <CheckCircle2 className="h-3 w-3 mr-1" /> Confirm
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-6 text-[10px] px-2"
                onClick={() => handleReject(c)}
              >
                <XCircle className="h-3 w-3 mr-1" /> Reject
              </Button>
            </div>
            {c.requiresReview && (
              <div className="mt-1 flex items-center gap-1 text-[9px] text-amber-700">
                <AlertTriangle className="h-2.5 w-2.5" /> Manual review required
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Confirmation dialog */}
      <Dialog open={!!confirmCandidate} onOpenChange={(open) => !open && setConfirmCandidate(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Match</DialogTitle>
          </DialogHeader>
          {confirmCandidate && (
            <div className="space-y-3">
              <div className="rounded-md border p-3 bg-muted/30">
                <p className="text-sm font-semibold">{confirmCandidate.studentName}</p>
                <p className="text-xs text-muted-foreground font-mono">{confirmCandidate.studentCode}</p>
                <p className="text-xs text-muted-foreground mt-1">Confidence: <ConfidenceBandPill band={confirmCandidate.confidenceBand} /></p>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-semibold">Evidence used:</p>
                {confirmCandidate.positiveEvidence.slice(0, 3).map((e, i) => (
                  <div key={i} className="flex items-start gap-1 text-xs">
                    <CheckCircle2 className="h-3 w-3 text-emerald-600 mt-0.5 shrink-0" />
                    <span>{e.explanation}</span>
                  </div>
                ))}
                {confirmCandidate.conflictingEvidence.length > 0 && (
                  <p className="text-xs text-amber-700 mt-2">⚠ {confirmCandidate.conflictingEvidence.length} conflicting signal(s)</p>
                )}
              </div>
              <div className="rounded-md border border-amber-300 bg-amber-50 p-3">
                <p className="text-xs font-semibold text-amber-900">⚠ Important</p>
                <p className="text-xs text-amber-800 mt-1">
                  Confirming this match does <b>not</b> allocate the payment. Allocation is a separate explicit financial command.
                </p>
              </div>
            </div>
          )}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="ghost">Cancel</Button>
            </DialogClose>
            <Button onClick={handleConfirm} disabled={confirming}>
              {confirming ? 'Confirming…' : 'Confirm Match'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
