'use client'
import { useEffect, useState, useCallback } from 'react'
import { api, fmtDate } from '@/lib/api'
import { EmptyState, LoadingState, ErrorState, CardSkeleton } from '@/components/shared/states'
import {
  Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle,
} from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Tooltip, TooltipContent, TooltipTrigger,
} from '@/components/ui/tooltip'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { toast } from 'sonner'
import {
  Building2, Users, GitBranch, CreditCard, MessageSquare, Database, Download,
  Trash2, ShieldCheck, Save, Lock, AlertTriangle, Crown, Plus, ArrowRight,
  Webhook, CheckCircle2, XCircle, Sparkles, ChevronRight,
} from 'lucide-react'
import { cn } from '@/lib/utils'

interface OrgSettings {
  id: string
  name: string
  city: string | null
  currency: string
  contactPerson: string | null
  retentionDays: number
}
interface Member {
  id: string
  role: string
  active: boolean
  user: { id: string; name: string | null; email: string }
}
interface Branch {
  id: string
  name: string
  city: string | null
  active: boolean
}
interface Source {
  id: string
  label: string
  type: string
  provider: string | null
  active: boolean
  webhookSecret: string | null
}
interface Subscription {
  id: string
  plan: string
  status: string
  studentSeats: number
  messageQuota: number
  currentPeriodEnd: string | null
}
interface SettingsData {
  org: OrgSettings
  members: Member[]
  branches: Branch[]
  sources: Source[]
  templatesCount: number
  subscription: Subscription | null
}

const PERMISSIONS: { action: string; min: string }[] = [
  { action: 'View dashboards, reports & audit log', min: 'read_only' },
  { action: 'Confirm / reject match suggestions', min: 'reviewer' },
  { action: 'Manual entry, split, waive & refund', min: 'accountant' },
  { action: 'Manage members, branches & payment sources', min: 'admin' },
  { action: 'Billing, subscription & delete organization', min: 'owner' },
]

function roleBadgeClass(role: string): string {
  switch (role) {
    case 'owner': return 'bg-emerald-100 text-emerald-800 border-emerald-200'
    case 'admin': return 'bg-emerald-50 text-emerald-700 border-emerald-200'
    case 'accountant': return 'bg-amber-100 text-amber-800 border-amber-200'
    case 'reviewer': return 'bg-slate-100 text-slate-700 border-slate-200'
    case 'read_only': return 'bg-slate-50 text-slate-600 border-slate-200'
    default: return 'bg-slate-100 text-slate-600 border-slate-200'
  }
}

function planBadgeClass(plan: string): string {
  switch (plan) {
    case 'enterprise': return 'bg-emerald-100 text-emerald-800 border-emerald-200'
    case 'growth': return 'bg-amber-100 text-amber-800 border-amber-200'
    case 'free':
    default: return 'bg-slate-100 text-slate-700 border-slate-200'
  }
}

/** Export the full audit log as CSV (stand-in for full data export). */
async function exportAuditCsv() {
  try {
    const rows = await api<{ id: string; createdAt: string; actorName: string | null; actorRole: string | null; action: string; entityType: string; entityId: string | null; before: string | null; after: string | null; ipAddress: string | null }[]>('/api/audit')
    const headers = ['id', 'createdAt', 'actorName', 'actorRole', 'action', 'entityType', 'entityId', 'before', 'after', 'ipAddress']
    const esc = (v: unknown) => {
      if (v == null) return ''
      return `"${String(v).replace(/"/g, '""')}"`
    }
    const lines = [headers.join(',')]
    for (const r of rows) {
      lines.push([
        esc(r.id), esc(r.createdAt), esc(r.actorName), esc(r.actorRole),
        esc(r.action), esc(r.entityType), esc(r.entityId), esc(r.before), esc(r.after), esc(r.ipAddress),
      ].join(','))
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `audit-log-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(a); a.click(); a.remove()
    URL.revokeObjectURL(url)
    toast.success(`Exported ${rows.length} audit ${rows.length === 1 ? 'entry' : 'entries'}`)
  } catch (e) {
    toast.error((e as Error).message)
  }
}

export function SettingsView({ onOpenOnboarding }: { onOpenOnboarding?: () => void }) {
  const [data, setData] = useState<SettingsData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ name: '', city: '', contactPerson: '', currency: 'INR', retentionDays: 365 })
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [confirmText, setConfirmText] = useState('')

  const load = useCallback(() => {
    setLoading(true); setError(null)
    api<SettingsData>('/api/settings')
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => { load() }, [load])

  // Sync the org form when data arrives.
  useEffect(() => {
    if (data?.org) {
      setForm({
        name: data.org.name || '',
        city: data.org.city || '',
        contactPerson: data.org.contactPerson || '',
        currency: data.org.currency || 'INR',
        retentionDays: data.org.retentionDays ?? 365,
      })
    }
  }, [data])

  const save = async () => {
    setSaving(true)
    try {
      await api('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          name: form.name,
          city: form.city || null,
          contactPerson: form.contactPerson || null,
          currency: form.currency,
          retentionDays: Number(form.retentionDays) || 365,
        }),
      })
      toast.success('Organization settings saved')
      load()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteConfirm = () => {
    setDeleteOpen(false)
    setConfirmText('')
    toast.info('In production, this triggers a soft-delete + retention timer. (Disabled in demo.)')
  }

  if (loading) return (
    <div className="space-y-6">
      <div>
        <div className="h-7 w-40 rounded-md bg-muted/60 animate-pulse mb-2" />
        <div className="h-4 w-72 rounded-md bg-muted/40 animate-pulse" />
      </div>
      <CardSkeleton count={3} />
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="rounded-lg border p-4 space-y-3">
          <div className="h-5 w-32 rounded bg-muted/60 animate-pulse" />
          <div className="h-4 w-full rounded bg-muted/30 animate-pulse" />
          <div className="h-4 w-3/4 rounded bg-muted/30 animate-pulse" />
        </div>
      ))}
    </div>
  )
  if (error) return <ErrorState message={error} onRetry={load} />
  if (!data) return null

  const { org, members, branches, sources, templatesCount, subscription } = data
  const canDelete = confirmText.trim() === org.name

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Settings</h1>
          <p className="text-sm text-muted-foreground">Manage your organization, members, sources, retention and billing.</p>
        </div>
      </div>

      {/* 0. Onboarding wizard launcher */}
      {onOpenOnboarding && (
        <Card className="border-emerald-200 bg-gradient-to-r from-emerald-50 to-amber-50 dark:from-emerald-950/20 dark:to-amber-950/20">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600 text-white">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold">Run onboarding wizard</p>
                <p className="text-xs text-muted-foreground">Set up institute details, payment sources, and WhatsApp in ~3 minutes.</p>
              </div>
            </div>
            <Button size="sm" onClick={onOpenOnboarding} className="gap-1.5 shrink-0">
              Start wizard <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </CardContent>
        </Card>
      )}

      {/* 1. Organization */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><Building2 className="h-4 w-4 text-muted-foreground" /> Organization</CardTitle>
          <CardDescription className="text-xs">Basic details for {org.name}. Changes are audit-logged.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="org-name" className="text-xs">Organization name</Label>
              <Input id="org-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="h-9" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="org-city" className="text-xs">City</Label>
              <Input id="org-city" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="e.g. Pune" className="h-9" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="org-contact" className="text-xs">Contact person</Label>
              <Input id="org-contact" value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} placeholder="e.g. Accounts head" className="h-9" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="org-currency" className="text-xs">Currency</Label>
              <Select value={form.currency} onValueChange={(v) => setForm({ ...form, currency: v })}>
                <SelectTrigger id="org-currency" className="w-full h-9 text-xs"><SelectValue placeholder="Currency" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="INR" className="text-xs">INR — Indian Rupee</SelectItem>
                  <SelectItem value="USD" className="text-xs">USD — US Dollar</SelectItem>
                  <SelectItem value="EUR" className="text-xs">EUR — Euro</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="org-retention" className="text-xs">Data retention (days)</Label>
              <Input
                id="org-retention"
                type="number"
                min={30}
                value={form.retentionDays}
                onChange={(e) => setForm({ ...form, retentionDays: Number(e.target.value) })}
                className="h-9 max-w-[200px]"
              />
              <p className="text-[11px] text-muted-foreground">Audit logs and deleted records are purged after this many days. Minimum 30.</p>
            </div>
          </div>
        </CardContent>
        <CardFooter className="border-t pt-4 justify-end">
          <Button size="sm" className="gap-1.5" onClick={save} disabled={saving || !form.name.trim()}>
            <Save className="h-3.5 w-3.5" /> {saving ? 'Saving…' : 'Save changes'}
          </Button>
        </CardFooter>
      </Card>

      {/* 2. Members & Roles */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><Users className="h-4 w-4 text-muted-foreground" /> Members &amp; Roles</CardTitle>
          <CardDescription className="text-xs">People with access to this organization.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Alert>
            <ShieldCheck className="h-4 w-4" />
            <AlertDescription>
              Roles enforced on all financial actions: <b>owner &gt; admin &gt; accountant &gt; reviewer &gt; read_only</b>.
            </AlertDescription>
          </Alert>

          {members.length === 0 ? (
            <EmptyState icon={Users} title="No members" description="Invite team members to collaborate." />
          ) : (
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs">Name</TableHead>
                    <TableHead className="text-xs">Email</TableHead>
                    <TableHead className="text-xs">Role</TableHead>
                    <TableHead className="text-xs text-right">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {members.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="text-sm font-medium">
                        <span className="flex items-center gap-1.5">
                          {m.role === 'owner' && <Crown className="h-3.5 w-3.5 text-amber-500" />}
                          {m.user.name || m.user.email}
                        </span>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{m.user.email}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className={cn('text-[10px] capitalize', roleBadgeClass(m.role))}>
                          {m.role.replace(/_/g, ' ')}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {m.active ? (
                          <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px]">active</Badge>
                        ) : (
                          <Badge variant="outline" className="bg-slate-100 text-slate-600 border-slate-200 text-[10px]">inactive</Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          {/* Role-permission matrix */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">Role permission matrix</p>
            <div className="rounded-md border overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40">
                    <TableHead className="text-xs min-w-[200px]">Action</TableHead>
                    <TableHead className="text-xs text-center w-[80px]">Owner</TableHead>
                    <TableHead className="text-xs text-center w-[80px]">Admin</TableHead>
                    <TableHead className="text-xs text-center w-[80px]">Accountant</TableHead>
                    <TableHead className="text-xs text-center w-[80px]">Reviewer</TableHead>
                    <TableHead className="text-xs text-center w-[80px]">Read-only</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {PERMISSIONS.map((p) => {
                    const roleRank: Record<string, number> = { owner: 4, admin: 3, accountant: 2, reviewer: 1, read_only: 0 }
                    const minRank = roleRank[p.min] ?? 0
                    return (
                      <TableRow key={p.action} className="hover:bg-muted/20">
                        <TableCell className="text-xs font-medium">{p.action}</TableCell>
                        {(['owner', 'admin', 'accountant', 'reviewer', 'read_only'] as const).map(role => {
                          const allowed = roleRank[role] >= minRank
                          return (
                            <TableCell key={role} className="text-center">
                              {allowed ? (
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 mx-auto" />
                              ) : (
                                <XCircle className="h-3.5 w-3.5 text-muted-foreground/30 mx-auto" />
                              )}
                            </TableCell>
                          )
                        })}
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
            <div className="flex items-center gap-4 mt-2 text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1"><CheckCircle2 className="h-3 w-3 text-emerald-600" /> Allowed</span>
              <span className="flex items-center gap-1"><XCircle className="h-3 w-3 text-muted-foreground/30" /> Not allowed</span>
              <span className="ml-auto">Roles cascade: owner {'>'} admin {'>'} accountant {'>'} reviewer {'>'} read-only</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 3. Branches */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><GitBranch className="h-4 w-4 text-muted-foreground" /> Branches</CardTitle>
          <CardDescription className="text-xs">Campuses and centres for this organization.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {branches.length === 0 ? (
            <EmptyState icon={GitBranch} title="No branches" description="Branches are created during onboarding or import." />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {branches.map((b) => (
                <div key={b.id} className="rounded-md border p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{b.name}</p>
                    <p className="text-xs text-muted-foreground truncate">{b.city || 'No city'}</p>
                  </div>
                  {b.active ? (
                    <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px] shrink-0">active</Badge>
                  ) : (
                    <Badge variant="outline" className="bg-slate-100 text-slate-600 border-slate-200 text-[10px] shrink-0">inactive</Badge>
                  )}
                </div>
              ))}
            </div>
          )}
          <Alert>
            <Lock className="h-4 w-4" />
            <AlertDescription>
              Manage branches via import or contact admin. Branches affect fee-instance generation and batch assignment.
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>

      {/* 4. Payment Sources */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><CreditCard className="h-4 w-4 text-muted-foreground" /> Payment Sources</CardTitle>
          <CardDescription className="text-xs">Bank accounts, UPI handles and gateways used to receive fees.</CardDescription>
          <CardAction>
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-block">
                  <Button variant="outline" size="sm" className="gap-1.5" disabled>
                    <Plus className="h-3.5 w-3.5" /> Add source
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent>Configure via your account manager</TooltipContent>
            </Tooltip>
          </CardAction>
        </CardHeader>
        <CardContent className="space-y-3">
          <Alert className="border-amber-200 bg-amber-50/50 text-amber-900 [&>svg]:text-amber-600">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>
              We never store bank passwords, UPI PINs, or card numbers. Only account labels.
            </AlertDescription>
          </Alert>

          {sources.length === 0 ? (
            <EmptyState icon={CreditCard} title="No payment sources" description="Add a bank, UPI or gateway source to start reconciling." />
          ) : (
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs">Label</TableHead>
                    <TableHead className="text-xs">Type</TableHead>
                    <TableHead className="text-xs">Provider</TableHead>
                    <TableHead className="text-xs">Webhook</TableHead>
                    <TableHead className="text-xs text-right">Active</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sources.map((s) => {
                    const isGateway = s.type === 'gateway'
                    const webhookConfigured = !!s.webhookSecret
                    return (
                      <TableRow key={s.id}>
                        <TableCell className="text-sm font-medium">{s.label}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-[10px] capitalize bg-slate-50 text-slate-700 border-slate-200">{s.type}</Badge>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">{s.provider || '—'}</TableCell>
                        <TableCell>
                          {isGateway ? (
                            <span className="inline-flex items-center gap-1 text-xs">
                              {webhookConfigured ? (
                                <><CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> <span className="text-emerald-700">configured</span></>
                              ) : (
                                <><XCircle className="h-3.5 w-3.5 text-red-500" /> <span className="text-red-600">not configured</span></>
                              )}
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          {s.active ? (
                            <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px]">active</Badge>
                          ) : (
                            <Badge variant="outline" className="bg-slate-100 text-slate-600 border-slate-200 text-[10px]">inactive</Badge>
                          )}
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

      {/* 5. WhatsApp & Consent */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><MessageSquare className="h-4 w-4 text-muted-foreground" /> WhatsApp &amp; Consent</CardTitle>
          <CardDescription className="text-xs">Messaging templates and consent status for fee reminders.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Message templates</p>
              <p className="text-xl font-semibold mt-0.5">{templatesCount}</p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Consent policy</p>
              <p className="text-sm font-medium mt-0.5">Opt-in required</p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Send without consent</p>
              <p className="text-sm font-medium mt-0.5 text-red-600">Blocked</p>
            </div>
          </div>
          <Alert>
            <ShieldCheck className="h-4 w-4" />
            <AlertDescription>
              Every message requires prior consent. Students can opt out at any time. Reminders, receipts and
              promise-to-pay replies are all logged in the Messages view.
            </AlertDescription>
          </Alert>
          <a href="?view=messages" className="inline-flex items-center gap-1 text-sm text-emerald-700 hover:text-emerald-800 hover:underline font-medium">
            Manage templates in Messages view <ArrowRight className="h-3.5 w-3.5" />
          </a>
        </CardContent>
      </Card>

      {/* 6. Data Retention */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><Database className="h-4 w-4 text-muted-foreground" /> Data Retention</CardTitle>
          <CardDescription className="text-xs">How long records are kept before automatic purge.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <div className="flex items-center justify-between rounded-md border p-3">
            <div>
              <p className="text-sm font-medium">Current retention period</p>
              <p className="text-xs text-muted-foreground">Audit logs and soft-deleted records are purged after this period.</p>
            </div>
            <p className="text-lg font-semibold tabular-nums">{org.retentionDays} <span className="text-sm font-normal text-muted-foreground">days</span></p>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Adjust this value in the Organization form above. Changes apply to newly created records going forward.
          </p>
        </CardContent>
      </Card>

      {/* 7. Data Export */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><Download className="h-4 w-4 text-muted-foreground" /> Data Export</CardTitle>
          <CardDescription className="text-xs">Download a CSV of your audit log, or request a full export.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-md border p-3">
            <div className="min-w-0">
              <p className="text-sm font-medium">Export audit log</p>
              <p className="text-xs text-muted-foreground">Download every recorded action as a CSV file.</p>
            </div>
            <Button variant="outline" size="sm" className="gap-1.5 shrink-0" onClick={exportAuditCsv}>
              <Download className="h-3.5 w-3.5" /> Export audit log
            </Button>
          </div>
          <Alert>
            <Database className="h-4 w-4" />
            <AlertDescription>
              A full data export (students, payments, fee ledger, messages) is available on request —
              contact your account manager or email <b>support@feematch.in</b>.
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>

      {/* 8. Account Deletion (danger zone) */}
      <Card className="border-red-300">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2 text-red-700"><Trash2 className="h-4 w-4" /> Account Deletion</CardTitle>
          <CardDescription className="text-xs">Permanently remove this organization. This action cannot be undone.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>Danger zone</AlertTitle>
            <AlertDescription>
              Deleting the organization soft-deletes all associated data and starts a {org.retentionDays}-day
              retention timer. After the timer expires, data is permanently purged. This is disabled in the demo.
            </AlertDescription>
          </Alert>
          <div className="flex justify-end">
            <AlertDialog open={deleteOpen} onOpenChange={(o) => { setDeleteOpen(o); if (!o) setConfirmText('') }}>
              <Button variant="destructive" size="sm" className="gap-1.5" onClick={() => setDeleteOpen(true)}>
                <Trash2 className="h-3.5 w-3.5" /> Delete organization
              </Button>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete “{org.name}”?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This will soft-delete the organization and all its data, then start a {org.retentionDays}-day
                    retention timer. To confirm, type the organization name <b>{org.name}</b> below.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <div className="space-y-1.5">
                  <Label htmlFor="confirm-delete" className="text-xs">Type the organization name to confirm</Label>
                  <Input
                    id="confirm-delete"
                    value={confirmText}
                    onChange={(e) => setConfirmText(e.target.value)}
                    placeholder={org.name}
                    className="h-9"
                    autoComplete="off"
                  />
                </div>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={handleDeleteConfirm}
                    disabled={!canDelete}
                    className={cn(!canDelete && 'opacity-50 pointer-events-none')}
                  >
                    Delete organization
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </CardContent>
      </Card>

      {/* 9. Subscription */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><Crown className="h-4 w-4 text-amber-500" /> Subscription</CardTitle>
          <CardDescription className="text-xs">Current plan and usage limits.</CardDescription>
        </CardHeader>
        <CardContent>
          {subscription ? (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Plan</p>
                <div className="mt-1 flex items-center gap-1.5">
                  <Badge variant="outline" className={cn('text-[10px] capitalize', planBadgeClass(subscription.plan))}>{subscription.plan}</Badge>
                  <Badge variant="outline" className={cn('text-[10px] capitalize', subscription.status === 'active' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-600 border-slate-200')}>{subscription.status}</Badge>
                </div>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Student seats</p>
                <p className="text-xl font-semibold mt-0.5 tabular-nums">{subscription.studentSeats}</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Message quota</p>
                <p className="text-xl font-semibold mt-0.5 tabular-nums">{subscription.messageQuota}</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Period ends</p>
                <p className="text-sm font-medium mt-1">{subscription.currentPeriodEnd ? fmtDate(subscription.currentPeriodEnd) : '—'}</p>
              </div>
            </div>
          ) : (
            <EmptyState icon={Crown} title="No subscription" description="Contact support to set up a plan." />
          )}
        </CardContent>
      </Card>
    </div>
  )
}
