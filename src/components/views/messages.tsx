'use client'
import { useEffect, useMemo, useState, useCallback } from 'react'
import { api, fmtDateTime, type ViewKey } from '@/lib/api'
import { StatusBadge } from '@/components/shared/status-badge'
import { EmptyState, LoadingState, ErrorState, TableSkeleton, CardSkeleton } from '@/components/shared/states'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from '@/components/ui/dialog'
import {
  Table, TableHeader, TableBody, TableHead, TableRow, TableCell,
} from '@/components/ui/table'
import { toast } from 'sonner'
import {
  MessageSquare, Send, FileText, ListTree, Search, Eye, Phone, Ban,
  AlertTriangle, ShieldAlert, RefreshCw, Pencil, Save, Inbox,
} from 'lucide-react'
import { cn } from '@/lib/utils'

// ───────────────────────── Types ─────────────────────────

interface Consent {
  id: string; channel: string; status: string; method: string | null
}
interface StudentContact {
  id: string; relation: string; name: string; phone: string; isPrimary: boolean
}
interface Student {
  id: string; studentCode: string; name: string
  batchId: string | null; branchId: string | null; active: boolean
  contacts: StudentContact[]; consents: Consent[]
  batch?: { id: string; name: string } | null
  branch?: { id: string; name: string } | null
}
interface MessageTemplate {
  id: string; key: string; name: string; body: string; category: string; approved: boolean
}
interface MessageLog {
  id: string; templateKey: string; templateId: string | null
  recipientPhone: string; body: string
  deliveryState: string; readState: boolean; costCategory: string
  sentBy: string | null; sentAt: string | null; createdAt: string
  student?: { id: string; name: string; studentCode: string } | null
  template?: { id: string; key: string; name: string } | null
}

// Supported variables per template key (documented for editors + the Send form).
const TEMPLATE_VARS: Record<string, string[]> = {
  payment_received: ['parent_name', 'student_name', 'student_code', 'amount', 'date', 'utr'],
  not_found: ['parent_name', 'student_name', 'payer_name', 'amount', 'date'],
  send_utr: ['parent_name', 'student_name', 'amount', 'date'],
  partial: ['parent_name', 'student_name', 'student_code', 'paid_amount', 'total_amount', 'remaining', 'date'],
  remaining: ['parent_name', 'student_name', 'student_code', 'remaining', 'due_date'],
  upcoming: ['parent_name', 'student_name', 'student_code', 'amount', 'due_date'],
  overdue: ['parent_name', 'student_name', 'student_code', 'amount', 'due_date', 'days_overdue'],
  receipt: ['parent_name', 'student_name', 'student_code', 'amount', 'date', 'utr', 'receipt_no'],
  promise_to_pay: ['parent_name', 'student_name', 'student_code', 'amount', 'promise_date'],
}

const TEMPLATE_KEYS = Object.keys(TEMPLATE_VARS)

const DELIVERY_STATES = ['all', 'queued', 'sent', 'delivered', 'read', 'failed', 'opted_out']

// Extract {{var}} tokens from a template body, preserving order of first appearance.
function extractVars(body: string): string[] {
  const re = /{{\s*(\w+)\s*}}/g
  const out: string[] = []
  let m: RegExpExecArray | null
  while ((m = re.exec(body)) !== null) {
    if (!out.includes(m[1])) out.push(m[1])
  }
  return out
}

// Render a template body, wrapping {{variables}} in highlighted chips.
function renderBody(body: string) {
  const parts = body.split(/({{\s*\w+\s*}})/g)
  return parts.map((p, i) => {
    if (/^{{\s*\w+\s*}}$/.test(p)) {
      return (
        <span key={i} className="inline-flex items-center rounded bg-amber-100 px-1 py-0.5 text-amber-800 font-medium text-[12px]">
          {p}
        </span>
      )
    }
    return <span key={i}>{p}</span>
  })
}

function consentOf(s: Student | undefined): string {
  if (!s) return 'none'
  const c = s.consents.find(x => x.channel === 'whatsapp')
  return c?.status || 'pending'
}

function canSend(consent: string): boolean {
  return consent === 'granted'
}

// ───────────────────────── Main view ─────────────────────────

export function MessagesView() {
  const [tab, setTab] = useState<'send' | 'templates' | 'logs'>('send')

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Messages</h1>
          <p className="text-sm text-muted-foreground">WhatsApp templates, consent, and delivery tracking.</p>
        </div>
      </div>

      {/* Consent info banner */}
      <Alert className="border-amber-200 bg-amber-50 text-amber-900 [&>svg]:text-amber-600">
        <ShieldAlert className="h-4 w-4" />
        <AlertTitle className="text-amber-900">Consent required</AlertTitle>
        <AlertDescription className="text-amber-800">
          Messages are only sent to students with granted WhatsApp consent. Denied/opted-out students are blocked.
        </AlertDescription>
      </Alert>

      <Tabs value={tab} onValueChange={(v) => setTab(v as any)}>
        <TabsList>
          <TabsTrigger value="send" className="gap-1.5"><Send className="h-3.5 w-3.5" /> Send</TabsTrigger>
          <TabsTrigger value="templates" className="gap-1.5"><FileText className="h-3.5 w-3.5" /> Templates</TabsTrigger>
          <TabsTrigger value="logs" className="gap-1.5"><ListTree className="h-3.5 w-3.5" /> Logs</TabsTrigger>
        </TabsList>

        <TabsContent value="send" className="mt-4">
          <SendTab />
        </TabsContent>
        <TabsContent value="templates" className="mt-4">
          <TemplatesTab />
        </TabsContent>
        <TabsContent value="logs" className="mt-4">
          <LogsTab />
        </TabsContent>
      </Tabs>
    </div>
  )
}

// ───────────────────────── Send tab ─────────────────────────

function SendTab() {
  const [students, setStudents] = useState<Student[]>([])
  const [templates, setTemplates] = useState<MessageTemplate[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [studentSearch, setStudentSearch] = useState('')
  const [studentId, setStudentId] = useState<string>('')
  const [templateKey, setTemplateKey] = useState<string>('')
  const [variables, setVariables] = useState<Record<string, string>>({})
  const [sending, setSending] = useState(false)

  const load = useCallback(() => {
    setLoading(true); setError(null)
    Promise.all([
      api<Student[]>('/api/students'),
      api<MessageTemplate[]>('/api/messages/templates'),
    ]).then(([s, t]) => {
      setStudents(s); setTemplates(t)
      // default-select first template key for convenience (only if none chosen yet)
      setTemplateKey(prev => prev || (t.length ? t[0].key : ''))
    }).catch(e => setError(e.message)).finally(() => setLoading(false))
  }, [])

  useEffect(load, [])

  const selectedStudent = useMemo(
    () => students.find(s => s.id === studentId),
    [students, studentId],
  )
  const selectedTemplate = useMemo(
    () => templates.find(t => t.key === templateKey),
    [templates, templateKey],
  )

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase()
    if (!q) return students
    return students.filter(s =>
      s.name.toLowerCase().includes(q) || s.studentCode.toLowerCase().includes(q),
    )
  }, [students, studentSearch])

  const detectedVars = useMemo(
    () => selectedTemplate ? extractVars(selectedTemplate.body) : [],
    [selectedTemplate],
  )

  const consent = consentOf(selectedStudent)
  const blocked = !selectedStudent || !canSend(consent)
  const primaryContact = selectedStudent?.contacts.find(c => c.isPrimary) || selectedStudent?.contacts[0]

  // reset variables when template changes
  useEffect(() => {
    setVariables({})
  }, [templateKey])

  const handleSend = async () => {
    if (!selectedStudent || !selectedTemplate) return
    if (blocked) {
      toast.error('Cannot send message', {
        description: `Student consent is "${consent}". WhatsApp consent (granted) is required.`,
      })
      return
    }
    setSending(true)
    try {
      await api('/api/messages/send', {
        method: 'POST',
        body: JSON.stringify({
          studentId: selectedStudent.id,
          templateKey: selectedTemplate.key,
          variables,
        }),
      })
      toast.success('Message queued', {
        description: `${selectedTemplate.key} → ${selectedStudent.name} (${primaryContact?.phone || 'no phone'})`,
      })
      setVariables({})
    } catch (e: any) {
      // Consent-blocked (403) gets a clearer explanation
      if (/consent|blocked|403/i.test(e.message)) {
        toast.error('Send blocked — consent required', {
          description: 'Grant WhatsApp consent for this student before sending.',
        })
      } else {
        toast.error('Failed to send message', { description: e.message })
      }
    } finally {
      setSending(false)
    }
  }

  if (loading) return (
    <div className="space-y-4">
      <div>
        <div className="h-7 w-40 rounded-md bg-muted/60 animate-pulse mb-2" />
        <div className="h-4 w-72 rounded-md bg-muted/40 animate-pulse" />
      </div>
      <div className="rounded-lg border bg-amber-50/50 h-12 animate-pulse" />
      <div className="rounded-lg border p-4 space-y-3">
        <div className="h-9 w-full rounded bg-muted/40 animate-pulse" />
        <div className="h-32 w-full rounded bg-muted/30 animate-pulse" />
      </div>
    </div>
  )
  if (error) return <ErrorState message={error} onRetry={load} />

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
      {/* Composer */}
      <div className="lg:col-span-3">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2"><Send className="h-4 w-4" /> Send message</CardTitle>
            <CardDescription className="text-xs">Choose a consented student and a template. Variables are filled in below.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Student selector with search above */}
            <div className="space-y-1.5">
              <Label className="text-xs">Student</Label>
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="Search by name or code…"
                  className="h-9 pl-8 text-sm"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                />
              </div>
              <Select value={studentId} onValueChange={setStudentId}>
                <SelectTrigger className="w-full h-9 text-sm">
                  <SelectValue placeholder={filteredStudents.length ? 'Select student…' : 'No students match'} />
                </SelectTrigger>
                <SelectContent className="max-h-72">
                  {filteredStudents.length === 0 ? (
                    <div className="px-3 py-6 text-center text-xs text-muted-foreground">No students match this search.</div>
                  ) : filteredStudents.slice(0, 200).map(s => {
                    const c = consentOf(s)
                    return (
                      <SelectItem key={s.id} value={s.id} className="py-2">
                        <div className="flex items-center justify-between gap-2 w-full">
                          <div className="min-w-0">
                            <p className="text-sm font-medium truncate">{s.name}</p>
                            <p className="text-[11px] text-muted-foreground truncate">{s.studentCode}{s.batch ? ` · ${s.batch.name}` : ''}</p>
                          </div>
                          <Badge
                            variant="outline"
                            className={cn(
                              'text-[10px] capitalize ml-2 shrink-0',
                              c === 'granted' && 'bg-emerald-50 text-emerald-700 border-emerald-200',
                              c === 'denied' && 'bg-red-50 text-red-700 border-red-200',
                              c === 'opted_out' && 'bg-slate-50 text-slate-600 border-slate-200',
                              c === 'pending' && 'bg-amber-50 text-amber-700 border-amber-200',
                              c === 'none' && 'bg-slate-50 text-slate-500 border-slate-200',
                            )}
                          >
                            {c === 'none' ? 'no consent' : c.replace(/_/g, ' ')}
                          </Badge>
                        </div>
                      </SelectItem>
                    )
                  })}
                </SelectContent>
              </Select>
            </div>

            {/* Consent warning */}
            {selectedStudent && !canSend(consent) && (
              <Alert className="border-red-200 bg-red-50 text-red-900 [&>svg]:text-red-600">
                <Ban className="h-4 w-4" />
                <AlertTitle className="text-red-900">Sending blocked</AlertTitle>
                <AlertDescription className="text-red-800">
                  This student&apos;s WhatsApp consent is <b className="capitalize">{consent.replace(/_/g, ' ')}</b>. Grant consent (Settings → Students) before sending.
                </AlertDescription>
              </Alert>
            )}

            {/* Template selector */}
            <div className="space-y-1.5">
              <Label className="text-xs">Template</Label>
              <Select value={templateKey} onValueChange={setTemplateKey}>
                <SelectTrigger className="w-full h-9 text-sm">
                  <SelectValue placeholder="Select template…" />
                </SelectTrigger>
                <SelectContent className="max-h-72">
                  {TEMPLATE_KEYS.map(k => {
                    const t = templates.find(x => x.key === k)
                    return (
                      <SelectItem key={k} value={k} className="py-2">
                        <div className="flex items-center justify-between gap-2 w-full">
                          <span className="text-sm font-medium">{t?.name || k.replace(/_/g, ' ')}</span>
                          <code className="text-[10px] text-muted-foreground">{k}</code>
                        </div>
                      </SelectItem>
                    )
                  })}
                </SelectContent>
              </Select>
            </div>

            {/* Body preview + variable inputs */}
            {selectedTemplate && (
              <div className="space-y-3 rounded-md border bg-muted/30 p-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Preview</p>
                  <Badge variant="outline" className="text-[10px] capitalize">{selectedTemplate.category}</Badge>
                </div>
                <p className="text-sm leading-relaxed whitespace-pre-wrap">{renderBody(selectedTemplate.body)}</p>

                {detectedVars.length > 0 ? (
                  <div className="space-y-2 pt-1">
                    <p className="text-xs font-medium text-muted-foreground">Variables</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {detectedVars.map(v => (
                        <div key={v} className="space-y-1">
                          <Label className="text-[11px] text-muted-foreground font-mono">{`{{${v}}}`}</Label>
                          <Input
                            className="h-8 text-sm"
                            placeholder={`value for ${v}`}
                            value={variables[v] || ''}
                            onChange={(e) => setVariables(prev => ({ ...prev, [v]: e.target.value }))}
                          />
                        </div>
                      ))}
                    </div>
                    <p className="text-[11px] text-muted-foreground pt-1">
                      <span className="font-mono">parent_name</span>, <span className="font-mono">student_name</span>, and <span className="font-mono">student_code</span> are auto-filled from the student record if left blank.
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">This template has no variables.</p>
                )}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <p className="text-xs text-muted-foreground">
                {primaryContact ? (
                  <span className="inline-flex items-center gap-1"><Phone className="h-3 w-3" /> {primaryContact.phone}</span>
                ) : 'No primary contact on file'}
              </p>
              <Button onClick={handleSend} disabled={blocked || sending || !selectedTemplate} className="gap-2">
                <Send className="h-4 w-4" /> {sending ? 'Sending…' : 'Send message'}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Side panel: selected student summary */}
      <div className="lg:col-span-2">
        <Card className="h-full">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2"><MessageSquare className="h-4 w-4" /> Recipient</CardTitle>
            <CardDescription className="text-xs">Selected student summary.</CardDescription>
          </CardHeader>
          <CardContent>
            {!selectedStudent ? (
              <EmptyState icon={MessageSquare} title="No student selected" description="Pick a student from the selector to view their contact and consent." />
            ) : (
              <div className="space-y-3 text-sm">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-medium">{selectedStudent.name}</p>
                    <p className="text-xs text-muted-foreground">{selectedStudent.studentCode}</p>
                  </div>
                  <StatusBadge status={consent === 'none' ? 'pending' : consent} label={consent === 'none' ? 'no consent' : consent.replace(/_/g, ' ')} />
                </div>
                <div className="grid grid-cols-1 gap-1.5 rounded-md border p-2.5">
                  {selectedStudent.contacts.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No contacts on file.</p>
                  ) : selectedStudent.contacts.map(c => (
                    <div key={c.id} className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm truncate">{c.name} <span className="text-xs text-muted-foreground">· {c.relation}</span></p>
                        <p className="text-xs text-muted-foreground truncate">{c.phone}</p>
                      </div>
                      {c.isPrimary && <Badge variant="outline" className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200">primary</Badge>}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-md border p-2">
                    <p className="text-muted-foreground">Batch</p>
                    <p className="font-medium truncate">{selectedStudent.batch?.name || '—'}</p>
                  </div>
                  <div className="rounded-md border p-2">
                    <p className="text-muted-foreground">Branch</p>
                    <p className="font-medium truncate">{selectedStudent.branch?.name || '—'}</p>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

// ───────────────────────── Templates tab ─────────────────────────

function TemplatesTab() {
  const [templates, setTemplates] = useState<MessageTemplate[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<MessageTemplate | null>(null)

  const load = useCallback(() => {
    setLoading(true); setError(null)
    api<MessageTemplate[]>('/api/messages/templates')
      .then(setTemplates).catch(e => setError(e.message)).finally(() => setLoading(false))
  }, [])

  useEffect(load, [])

  return (
    <Card>
      <CardHeader className="pb-3 flex-row items-center justify-between space-y-0">
        <div>
          <CardTitle className="text-base flex items-center gap-2"><FileText className="h-4 w-4" /> Template library</CardTitle>
          <CardDescription className="text-xs">Edit body text for any of the 9 WhatsApp templates.</CardDescription>
        </div>
        <Button variant="outline" size="sm" onClick={load} className="gap-2"><RefreshCw className="h-3.5 w-3.5" /> Refresh</Button>
      </CardHeader>
      <CardContent>
        {loading ? <LoadingState rows={5} /> :
         error ? <ErrorState message={error} onRetry={load} /> :
         templates.length === 0 ? (
          <EmptyState icon={FileText} title="No templates" description="Templates are seeded on first run. Try refreshing." />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {templates.map(t => (
              <div key={t.id} className="rounded-md border p-3 flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{t.name}</p>
                    <code className="text-[11px] text-muted-foreground">{t.key}</code>
                  </div>
                  <Badge variant="outline" className="text-[10px] capitalize shrink-0">{t.category}</Badge>
                </div>
                <p className="text-xs text-muted-foreground line-clamp-2 whitespace-pre-wrap">{t.body}</p>
                <div className="flex items-center justify-between pt-1">
                  <p className="text-[11px] text-muted-foreground">
                    {(TEMPLATE_VARS[t.key] || []).length} variable{(TEMPLATE_VARS[t.key] || []).length === 1 ? '' : 's'}
                  </p>
                  <Button size="sm" variant="outline" className="h-7 gap-1.5 text-xs" onClick={() => setEditing(t)}>
                    <Pencil className="h-3 w-3" /> Edit
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>

      {editing && (
        <TemplateEditDialog
          template={editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load() }}
        />
      )}
    </Card>
  )
}

function TemplateEditDialog({
  template, onClose, onSaved,
}: {
  template: MessageTemplate; onClose: () => void; onSaved: () => void
}) {
  const [body, setBody] = useState(template.body)
  const [name, setName] = useState(template.name)
  const [saving, setSaving] = useState(false)
  const supported = TEMPLATE_VARS[template.key] || []
  const detected = extractVars(body)

  const handleSave = async () => {
    setSaving(true)
    try {
      await api('/api/messages/templates', {
        method: 'POST',
        body: JSON.stringify({ key: template.key, name, body, category: template.category }),
      })
      toast.success('Template saved', { description: `${template.key} updated.` })
      onSaved()
    } catch (e: any) {
      toast.error('Failed to save template', { description: e.message })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><FileText className="h-4 w-4" /> Edit template</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div className="flex items-center gap-2 flex-wrap">
            <code className="text-xs bg-muted px-2 py-1 rounded">{template.key}</code>
            <Badge variant="outline" className="text-[10px] capitalize">{template.category}</Badge>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Display name</Label>
            <Input className="h-9 text-sm" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Body</Label>
            <Textarea
              rows={8}
              className="text-sm font-mono leading-relaxed"
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </div>
          <div className="rounded-md border bg-muted/30 p-2.5 space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">Available variables</p>
            <div className="flex flex-wrap gap-1.5">
              {supported.length === 0 ? (
                <span className="text-xs text-muted-foreground">No variables documented.</span>
              ) : supported.map(v => (
                <code key={v} className={cn(
                  'text-[11px] px-1.5 py-0.5 rounded',
                  detected.includes(v) ? 'bg-emerald-100 text-emerald-800' : 'bg-muted text-muted-foreground',
                )}>{`{{${v}}}`}</code>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground pt-1">
              Green = used in body. Use <span className="font-mono">{`{{variable}}`}</span> syntax.
            </p>
          </div>
          <div className="rounded-md border p-2.5">
            <p className="text-xs font-medium text-muted-foreground mb-1.5">Preview</p>
            <p className="text-sm leading-relaxed whitespace-pre-wrap">{renderBody(body)}</p>
          </div>
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline" disabled={saving}>Cancel</Button>
          </DialogClose>
          <Button onClick={handleSave} disabled={saving} className="gap-2">
            <Save className="h-4 w-4" /> {saving ? 'Saving…' : 'Save template'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ───────────────────────── Logs tab ─────────────────────────

function LogsTab() {
  const [logs, setLogs] = useState<MessageLog[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<string>('all')

  const load = useCallback(() => {
    setLoading(true); setError(null)
    api<MessageLog[]>('/api/messages/logs')
      .then(setLogs).catch(e => setError(e.message)).finally(() => setLoading(false))
  }, [])

  useEffect(load, [])

  const filtered = useMemo(() => {
    if (filter === 'all') return logs
    return logs.filter(l => l.deliveryState === filter)
  }, [logs, filter])

  return (
    <Card>
      <CardHeader className="pb-3 flex-row items-center justify-between space-y-0">
        <div>
          <CardTitle className="text-base flex items-center gap-2"><ListTree className="h-4 w-4" /> Message logs</CardTitle>
          <CardDescription className="text-xs">Delivery & read state for recent messages.</CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Select value={filter} onValueChange={setFilter}>
            <SelectTrigger className="h-8 w-[140px] text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              {DELIVERY_STATES.map(s => (
                <SelectItem key={s} value={s} className="text-xs capitalize">{s === 'all' ? 'All states' : s.replace(/_/g, ' ')}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" onClick={load} className="gap-2 h-8"><RefreshCw className="h-3.5 w-3.5" /> Refresh</Button>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? <LoadingState rows={6} /> :
         error ? <ErrorState message={error} onRetry={load} /> :
         filtered.length === 0 ? (
          <EmptyState icon={Inbox} title="No messages" description={filter === 'all' ? 'No messages have been sent yet.' : `No messages with state "${filter.replace(/_/g, ' ')}".`} />
         ) : (
          <ScrollArea className="max-h-[60vh]">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="min-w-[140px]">Sent at</TableHead>
                  <TableHead className="min-w-[160px]">Student</TableHead>
                  <TableHead className="min-w-[140px]">Template</TableHead>
                  <TableHead className="min-w-[130px]">Recipient</TableHead>
                  <TableHead className="min-w-[110px]">Delivery</TableHead>
                  <TableHead className="min-w-[60px]">Read</TableHead>
                  <TableHead className="min-w-[110px]">Cost</TableHead>
                  <TableHead className="min-w-[110px]">Sent by</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map(l => (
                  <TableRow key={l.id}>
                    <TableCell className="text-xs text-muted-foreground">{fmtDateTime(l.sentAt || l.createdAt)}</TableCell>
                    <TableCell>
                      {l.student ? (
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">{l.student.name}</p>
                          <p className="text-[11px] text-muted-foreground">{l.student.studentCode}</p>
                        </div>
                      ) : <span className="text-xs text-muted-foreground">—</span>}
                    </TableCell>
                    <TableCell>
                      <code className="text-[11px] text-muted-foreground">{l.templateKey}</code>
                    </TableCell>
                    <TableCell className="text-xs">{l.recipientPhone || '—'}</TableCell>
                    <TableCell><StatusBadge status={l.deliveryState} /></TableCell>
                    <TableCell>
                      {l.readState ? (
                        <Eye className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[10px] capitalize">{l.costCategory}</Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground font-mono">
                      {l.sentBy ? l.sentBy.slice(-8) : '—'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ScrollArea>
         )}
      </CardContent>
    </Card>
  )
}
