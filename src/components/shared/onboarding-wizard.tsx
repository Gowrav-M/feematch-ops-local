'use client'
import { useState, useEffect } from 'react'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Checkbox } from '@/components/ui/checkbox'
import { toast } from 'sonner'
import {
  Building2, Workflow, Users, CreditCard, MessageSquare,
  CheckCircle2, ChevronRight, ChevronLeft, X, Sparkles, Plus, Trash2,
} from 'lucide-react'
import type { ViewKey } from '@/lib/api'

interface Props {
  onClose: () => void
  onNavigate?: (v: ViewKey) => void
  session?: { organizationName: string; isDemo: boolean } | null
}

const STEPS = [
  { n: 1, label: 'Institute', icon: Building2 },
  { n: 2, label: 'Workflow', icon: Workflow },
  { n: 3, label: 'Students', icon: Users },
  { n: 4, label: 'Sources', icon: CreditCard },
  { n: 5, label: 'WhatsApp', icon: MessageSquare },
]

const WORKFLOW_OPTIONS = [
  { id: 'excel', label: 'Excel sheet', desc: 'Track fees in a spreadsheet' },
  { id: 'google_sheets', label: 'Google Sheets', desc: 'Cloud spreadsheet' },
  { id: 'erp', label: 'Existing ERP', desc: 'Another management system' },
  { id: 'manual', label: 'Manual register', desc: 'Paper or notebook' },
  { id: 'gateway', label: 'Payment gateway', desc: 'Razorpay, Cashfree, etc.' },
  { id: 'bank', label: 'Bank statement', desc: 'Reconcile from bank exports' },
  { id: 'upi', label: 'UPI screenshots', desc: 'Parents send UPI screenshots' },
]

export function OnboardingWizard({ onClose, onNavigate, session }: Props) {
  const [step, setStep] = useState(1)
  const [saving, setSaving] = useState(false)
  const [completed, setCompleted] = useState<Record<number, boolean>>({})

  // Step 1 state
  const [org, setOrg] = useState({
    name: session?.organizationName || '',
    city: '',
    contactPerson: '',
    currency: 'INR',
  })
  // Step 2
  const [workflows, setWorkflows] = useState<string[]>([])
  // Step 4
  const [sources, setSources] = useState<{ label: string; type: string; provider?: string; webhookSecret?: string }[]>([
    { label: '', type: 'bank' },
  ])
  // Step 5
  const [whatsapp, setWhatsapp] = useState({ sender: '+91 90000 00000', consentDefault: 'granted' })

  const toggleWorkflow = (id: string) => {
    setWorkflows(prev => prev.includes(id) ? prev.filter(w => w !== id) : [...prev, id])
  }

  const saveStep = async (n: number, extra?: any) => {
    setSaving(true)
    try {
      await api('/api/onboarding', {
        method: 'POST',
        body: JSON.stringify({ step: n, ...extra }),
      })
      setCompleted(prev => ({ ...prev, [n]: true }))
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const next = async () => {
    if (step === 1) {
      if (!org.name.trim()) { toast.error('Institute name is required'); return }
      await saveStep(1, { org })
      setStep(2)
    } else if (step === 2) {
      await saveStep(2, { workflows })
      setStep(3)
    } else if (step === 3) {
      setStep(4) // step 3 is informational — actual import happens in Imports view
    } else if (step === 4) {
      const validSources = sources.filter(s => s.label.trim())
      if (validSources.length > 0) await saveStep(4, { sources: validSources })
      setStep(5)
    } else if (step === 5) {
      await saveStep(5, { whatsappSender: whatsapp.sender, consentDefault: whatsapp.consentDefault })
      toast.success('Onboarding complete!')
      onClose()
    }
  }

  const back = () => step > 1 && setStep(step - 1)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <Card className="w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b px-6 py-4 bg-gradient-to-r from-emerald-50 to-amber-50 dark:from-emerald-950/20 dark:to-amber-950/20">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold">Set up your institute</h2>
              <p className="text-xs text-muted-foreground">Step {step} of {STEPS.length} — takes ~3 minutes</p>
            </div>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} className="h-8 w-8">
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Step indicator */}
        <div className="flex items-center gap-1 px-6 py-3 border-b bg-muted/30">
          {STEPS.map((s, i) => (
            <div key={s.n} className="flex items-center flex-1">
              <button
                onClick={() => s.n < step && setStep(s.n)}
                disabled={s.n > step}
                className={cn(
                  'flex items-center gap-1.5 text-xs font-medium transition-colors',
                  s.n === step ? 'text-foreground' : s.n < step ? 'text-emerald-600 cursor-pointer' : 'text-muted-foreground/50'
                )}
              >
                <div className={cn(
                  'flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold border-2 transition-all',
                  s.n === step ? 'border-primary bg-primary text-primary-foreground' :
                  s.n < step ? 'border-emerald-600 bg-emerald-600 text-white' :
                  'border-muted-foreground/30 text-muted-foreground/50'
                )}>
                  {s.n < step ? <CheckCircle2 className="h-3 w-3" /> : s.n}
                </div>
                <span className="hidden sm:inline">{s.label}</span>
              </button>
              {i < STEPS.length - 1 && (
                <div className={cn('h-0.5 flex-1 mx-1 rounded transition-colors', s.n < step ? 'bg-emerald-600' : 'bg-muted-foreground/20')} />
              )}
            </div>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {step === 1 && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold">Institute details</h3>
                <p className="text-xs text-muted-foreground mt-0.5">Basic information about your coaching institute.</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="ob-name" className="text-xs">Institute name *</Label>
                  <Input id="ob-name" value={org.name} onChange={e => setOrg({ ...org, name: e.target.value })} placeholder="e.g. BrightMinds Academy" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ob-city" className="text-xs">City</Label>
                  <Input id="ob-city" value={org.city} onChange={e => setOrg({ ...org, city: e.target.value })} placeholder="e.g. Pune" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ob-contact" className="text-xs">Contact person</Label>
                  <Input id="ob-contact" value={org.contactPerson} onChange={e => setOrg({ ...org, contactPerson: e.target.value })} placeholder="Owner or admin name" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Currency</Label>
                  <Select value={org.currency} onValueChange={v => setOrg({ ...org, currency: v })}>
                    <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="INR">INR (₹)</SelectItem>
                      <SelectItem value="USD">USD ($)</SelectItem>
                      <SelectItem value="AED">AED (د.إ)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="rounded-lg bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900 p-3 text-xs text-blue-800 dark:text-blue-300">
                <p className="font-medium">Time zone is set to Asia/Kolkata by default.</p>
                <p className="mt-0.5 text-blue-700 dark:text-blue-400">You can change this later in Settings.</p>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold">How do you currently manage fees?</h3>
                <p className="text-xs text-muted-foreground mt-0.5">Select all that apply. FeeMatch works alongside your existing tools — we never replace them.</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {WORKFLOW_OPTIONS.map(w => (
                  <label key={w.id} className={cn(
                    'flex items-start gap-2.5 rounded-lg border p-3 cursor-pointer transition-all hover:bg-muted/50',
                    workflows.includes(w.id) && 'border-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/20'
                  )}>
                    <Checkbox
                      checked={workflows.includes(w.id)}
                      onCheckedChange={() => toggleWorkflow(w.id)}
                      className="mt-0.5"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{w.label}</p>
                      <p className="text-[11px] text-muted-foreground">{w.desc}</p>
                    </div>
                  </label>
                ))}
              </div>
              {workflows.length > 0 && (
                <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900 p-3 text-xs text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5 inline mr-1" />
                  FeeMatch will reconcile payments from these sources without replacing them.
                </div>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold">Import your students</h3>
                <p className="text-xs text-muted-foreground mt-0.5">Upload a CSV or XLSX with your student list. You can do this now or skip and do it later.</p>
              </div>
              <Card className="border-dashed">
                <CardContent className="p-6 text-center">
                  <Users className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
                  <p className="text-sm font-medium">Student CSV import</p>
                  <p className="text-xs text-muted-foreground mt-1 mb-4">
                    Required columns: student ID, name, parent contact. Optional: batch, branch.
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2 justify-center">
                    <Button variant="default" size="sm" onClick={() => { onClose(); onNavigate?.('imports') }}>
                      <Plus className="h-3.5 w-3.5 mr-1.5" /> Go to Import Centre
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => setStep(4)}>
                      Skip for now
                    </Button>
                  </div>
                </CardContent>
              </Card>
              <div className="rounded-lg bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 p-3 text-xs text-amber-800 dark:text-amber-300">
                <p className="font-medium">Tip: You can re-run this import anytime from the Imports tab.</p>
                <p className="mt-0.5">Duplicate student IDs are automatically detected and flagged.</p>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold">Payment sources</h3>
                <p className="text-xs text-muted-foreground mt-0.5">Add your bank accounts, UPI IDs, and payment gateways. We only store labels — never passwords or PINs.</p>
              </div>
              <div className="space-y-2">
                {sources.map((s, i) => (
                  <div key={i} className="flex items-end gap-2 rounded-lg border p-3">
                    <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div className="space-y-1 sm:col-span-2">
                        <Label className="text-[11px] text-muted-foreground">Account label</Label>
                        <Input value={s.label} onChange={e => setSources(sources.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} placeholder="e.g. HDFC Current — 4521" className="h-8 text-sm" />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Type</Label>
                        <Select value={s.type} onValueChange={v => setSources(sources.map((x, j) => j === i ? { ...x, type: v, provider: v === 'gateway' ? 'razorpay' : undefined } : x))}>
                          <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="bank">Bank</SelectItem>
                            <SelectItem value="upi">UPI</SelectItem>
                            <SelectItem value="gateway">Gateway</SelectItem>
                            <SelectItem value="cash">Cash</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    {sources.length > 1 && (
                      <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => setSources(sources.filter((_, j) => j !== i))}>
                        <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                      </Button>
                    )}
                  </div>
                ))}
                <Button variant="outline" size="sm" className="w-full border-dashed" onClick={() => setSources([...sources, { label: '', type: 'bank' }])}>
                  <Plus className="h-3.5 w-3.5 mr-1.5" /> Add another source
                </Button>
              </div>
              <div className="rounded-lg bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900 p-3 text-xs text-red-800 dark:text-red-300">
                <p className="font-medium flex items-center gap-1.5"><CreditCard className="h-3.5 w-3.5" /> Security</p>
                <p className="mt-0.5">We never store bank passwords, UPI PINs, or card numbers. Only account labels for identification.</p>
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold">WhatsApp configuration</h3>
                <p className="text-xs text-muted-foreground mt-0.5">Configure WhatsApp messaging for payment receipts and reminders.</p>
              </div>
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="ob-wa" className="text-xs">WhatsApp sender number</Label>
                  <Input id="ob-wa" value={whatsapp.sender} onChange={e => setWhatsapp({ ...whatsapp, sender: e.target.value })} placeholder="+91 90000 00000" />
                  <p className="text-[11px] text-muted-foreground">This is your WhatsApp Business number. Connect via WhatsApp Business Platform.</p>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Default consent status for imported students</Label>
                  <Select value={whatsapp.consentDefault} onValueChange={v => setWhatsapp({ ...whatsapp, consentDefault: v })}>
                    <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="granted">Granted (opt-in by default)</SelectItem>
                      <SelectItem value="pending">Pending (ask each parent)</SelectItem>
                      <SelectItem value="denied">Denied (opt-in required explicitly)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900 p-3">
                <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300">9 pre-approved templates ready</p>
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5">Payment received, reminders, receipts, promise-to-pay, and more. Edit them in Messages.</p>
              </div>
              <div className="rounded-lg bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 p-3 text-xs text-amber-800 dark:text-amber-300">
                <p className="font-medium">Consent policy</p>
                <p className="mt-0.5">Messages are never sent to students without recorded consent. Parents can opt out anytime.</p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t px-6 py-3 bg-muted/30">
          <Button variant="ghost" size="sm" onClick={back} disabled={step === 1 || saving} className="gap-1">
            <ChevronLeft className="h-3.5 w-3.5" /> Back
          </Button>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={onClose}>Skip all</Button>
            <Button size="sm" onClick={next} disabled={saving} className="gap-1">
              {step === STEPS.length ? 'Finish' : 'Continue'}
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </Card>
    </div>
  )
}
