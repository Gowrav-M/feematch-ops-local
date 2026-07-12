'use client'
import { useEffect, useState, useCallback } from 'react'
import { api, fmtDate } from '@/lib/api'
import { EmptyState, ErrorState, CardSkeleton } from '@/components/shared/states'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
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
  Sparkles, ChevronRight, CheckCircle2, XCircle, Webhook,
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

const ROLE_RANK: Record<string, number> = { owner: 4, admin: 3, accountant: 2, reviewer: 1, read_only: 0 }

function roleBadgeClass(role: string): string {
  switch (role) {
    case 'owner': return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-900'
    case 'admin': return 'bg-emerald-50/70 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-900'
    case 'accountant': return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-900'
    case 'reviewer': return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800/40 dark:text-slate-300 dark:border-slate-700'
    case 'read_only': return 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800/30 dark:text-slate-400 dark:border-slate-700'
    default: return 'bg-slate-100 text-slate-600 border-slate-200'
  }
}

function planBadgeClass(plan: string): string {
  switch (plan) {
    case 'enterprise': return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-900'
    case 'growth': return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-900'
    case 'free':
    default: return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800/40 dark:text-slate-300 dark:border-slate-700'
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

/** Reusable flat panel header — section title + optional description + optional action. */
function PanelHeader({
  icon: Icon, title, description, action,
}: {
  icon: React.ComponentType<{ className?: string }>
  title: string
  description?: string
  action?: React.ReactNode
}) {
  return (
    <div className="px-4 py-3 border-b">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2 min-w-0">
          <Icon className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
          <div className="min-w-0">
            <h2 className="text-sm font-medium">{title}</h2>
            {description && <p className="text-[11px] text-muted-foreground mt-0.5">{description}</p>}
          </div>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
    </div>
  )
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
    <div className="space-y-4">
      <div>
        <div className="h-6 w-32 rounded bg-muted/60 animate-pulse mb-1.5" />
        <div className="h-3.5 w-72 rounded bg-muted/40 animate-pulse" />
      </div>
      <CardSkeleton count={3} />
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="rounded-lg border bg-card p-4 space-y-3">
          <div className="h-4 w-40 rounded bg-muted/60 animate-pulse" />
          <div className="h-3 w-full rounded bg-muted/30 animate-pulse" />
          <div className="h-3 w-2/3 rounded bg-muted/30 animate-pulse" />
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
      {/* Page header */}
      <div>
        <h1 className="text-lg font-semibold tracking-tight">Settings</h1>
        <p className="text-xs text-muted-foreground mt-0.5">Manage your organization, members, sources, retention and billing.</p>
      </div>

      {/* 0. Onboarding wizard launcher — flat panel, no gradient */}
      {onOpenOnboarding && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 dark:bg-emerald-950/20 dark:border-emerald-900 px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600 text-white shrink-0">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium">Run onboarding wizard</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">Set up institute details, payment sources, and WhatsApp in ~3 minutes.</p>
            </div>
          </div>
          <Button size="sm" onClick={onOpenOnboarding} className="gap-1.5 shrink-0 h-8 text-xs">
            Start wizard <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}

      {/* 1. Organization */}
      <div className="rounded-lg border bg-card">
        <PanelHeader icon={Building2} title="Organization" description={`Basic details for ${org.name}. Changes are audit-logged.`} />
        <div className="px-4 py-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="org-name" className="text-xs">Organization name</Label>
              <Input id="org-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="h-8 text-xs" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="org-city" className="text-xs">City</Label>
              <Input id="org-city" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="e.g. Pune" className="h-8 text-xs" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="org-contact" className="text-xs">Contact person</Label>
              <Input id="org-contact" value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} placeholder="e.g. Accounts head" className="h-8 text-xs" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="org-currency" className="text-xs">Currency</Label>
              <Select value={form.currency} onValueChange={(v) => setForm({ ...form, currency: v })}>
                <SelectTrigger id="org-currency" className="w-full h-8 text-xs" aria-label="Currency"><SelectValue placeholder="Currency" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="INR" className="text-xs">INR — Indian Rupee</SelectItem>
                  <SelectItem value="USD" className="text-xs">USD — US Dollar</SelectItem>
                  <SelectItem value="EUR" className="text-xs">EUR — Euro</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="org-retention" className="text-xs">Data retention (days)</Label>
              <div className="flex items-center gap-3">
                <Input
                  id="org-retention"
                  type="number"
                  min={30}
                  value={form.retentionDays}
                  onChange={(e) => setForm({ ...form, retentionDays: Number(e.target.value) })}
                  className="h-8 text-xs w-32 tabular-nums"
                />
                <p className="text-[11px] text-muted-foreground">Audit logs and deleted records are purged after this many days. Minimum 30.</p>
              </div>
            </div>
          </div>
        </div>
        <div className="px-4 py-3 border-t flex justify-end">
          <Button size="sm" className="gap-1.5 h-8 text-xs" onClick={save} disabled={saving || !form.name.trim()}>
            <Save className="h-3.5 w-3.5" /> {saving ? 'Saving…' : 'Save changes'}
          </Button>
        </div>
      </div>

      {/* 2. Members & Roles */}
      <div className="rounded-lg border bg-card">
        <PanelHeader icon={Users} title="Members & Roles" description="People with access to this organization." />
        <div className="divide-y">
          <div className="px-4 py-3">
            <div className="rounded-md border bg-muted/30 px-3 py-2 text-xs flex items-start gap-2">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 mt-0.5 text-muted-foreground" />
              <span className="text-muted-foreground">
                Roles enforced on all financial actions:{' '}
                <b className="text-foreground font-medium">owner {'>'} admin {'>'} accountant {'>'} reviewer {'>'} read_only</b>.
              </span>
            </div>
          </div>

          {members.length === 0 ? (
            <div className="px-4 py-3">
              <EmptyState icon={Users} title="No members" description="Invite team members to collaborate." />
            </div>
          ) : (
            <div className="px-4 py-2">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground">Name</TableHead>
                    <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground">Email</TableHead>
                    <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground">Role</TableHead>
                    <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground text-right">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {members.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="text-[13px] font-medium">
                        <span className="flex items-center gap-1.5">
                          {m.role === 'owner' && <Crown className="h-3.5 w-3.5 text-amber-500" />}
                          {m.user.name || m.user.email}
                        </span>
                      </TableCell>
                      <TableCell className="text-[13px] text-muted-foreground">{m.user.email}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className={cn('text-[10px] h-5 px-1.5 capitalize', roleBadgeClass(m.role))}>
                          {m.role.replace(/_/g, ' ')}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {m.active ? (
                          <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-900 text-[10px] h-5 px-1.5">active</Badge>
                        ) : (
                          <Badge variant="outline" className="bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/40 dark:text-slate-400 dark:border-slate-700 text-[10px] h-5 px-1.5">inactive</Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          {/* Role-permission matrix */}
          <div className="px-4 py-3">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2">Role permission matrix</p>
            <div className="rounded-md border overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/30">
                    <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground min-w-[200px]">Action</TableHead>
                    <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground text-center w-[80px]">Owner</TableHead>
                    <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground text-center w-[80px]">Admin</TableHead>
                    <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground text-center w-[80px]">Accountant</TableHead>
                    <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground text-center w-[80px]">Reviewer</TableHead>
                    <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground text-center w-[80px]">Read-only</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {PERMISSIONS.map((p) => {
                    const minRank = ROLE_RANK[p.min] ?? 0
                    return (
                      <TableRow key={p.action}>
                        <TableCell className="text-[11px] font-medium">{p.action}</TableCell>
                        {(['owner', 'admin', 'accountant', 'reviewer', 'read_only'] as const).map(role => {
                          const allowed = ROLE_RANK[role] >= minRank
                          return (
                            <TableCell key={role} className="text-center">
                              {allowed ? (
                                <CheckCircle2 className="h-3 w-3 text-emerald-600 mx-auto" />
                              ) : (
                                <XCircle className="h-3 w-3 text-muted-foreground/30 mx-auto" />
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
              <span className="ml-auto hidden sm:inline">Roles cascade: owner {'>'} admin {'>'} accountant {'>'} reviewer {'>'} read-only</span>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Branches */}
      <div className="rounded-lg border bg-card">
        <PanelHeader icon={GitBranch} title="Branches" description="Campuses and centres for this organization." />
        <div className="divide-y">
          <div className="px-4 py-3">
            {branches.length === 0 ? (
              <EmptyState icon={GitBranch} title="No branches" description="Branches are created during onboarding or import." />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {branches.map((b) => (
                  <div key={b.id} className="rounded-md border p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium truncate">{b.name}</p>
                      <p className="text-[11px] text-muted-foreground truncate">{b.city || 'No city'}</p>
                    </div>
                    {b.active ? (
                      <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-900 text-[10px] h-5 px-1.5 shrink-0">active</Badge>
                    ) : (
                      <Badge variant="outline" className="bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/40 dark:text-slate-400 dark:border-slate-700 text-[10px] h-5 px-1.5 shrink-0">inactive</Badge>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="px-4 py-3">
            <div className="rounded-md border bg-muted/30 px-3 py-2 text-xs flex items-start gap-2">
              <Lock className="h-3.5 w-3.5 shrink-0 mt-0.5 text-muted-foreground" />
              <span className="text-muted-foreground">
                Manage branches via import or contact admin. Branches affect fee-instance generation and batch assignment.
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Payment Sources */}
      <div className="rounded-lg border bg-card">
        <PanelHeader
          icon={CreditCard}
          title="Payment Sources"
          description="Bank accounts, UPI handles and gateways used to receive fees."
          action={
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-block">
                  <Button variant="outline" size="sm" className="gap-1.5 h-8 text-xs" disabled>
                    <Plus className="h-3.5 w-3.5" /> Add source
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent>Configure via your account manager</TooltipContent>
            </Tooltip>
          }
        />
        <div className="divide-y">
          <div className="px-4 py-3">
            <div className="rounded-md border border-amber-200 bg-amber-50/40 dark:bg-amber-950/20 px-3 py-2 text-xs flex items-start gap-2">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600" />
              <span className="text-amber-900 dark:text-amber-300">
                We never store bank passwords, UPI PINs, or card numbers. Only account labels.
              </span>
            </div>
          </div>

          {sources.length === 0 ? (
            <div className="px-4 py-3">
              <EmptyState icon={CreditCard} title="No payment sources" description="Add a bank, UPI or gateway source to start reconciling." />
            </div>
          ) : (
            <div className="px-4 py-2">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground">Label</TableHead>
                    <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground">Type</TableHead>
                    <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground">Provider</TableHead>
                    <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground">Webhook</TableHead>
                    <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground text-right">Active</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sources.map((s) => {
                    const isGateway = s.type === 'gateway'
                    const webhookConfigured = !!s.webhookSecret
                    return (
                      <TableRow key={s.id}>
                        <TableCell className="text-[13px] font-medium">{s.label}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-[10px] h-5 px-1.5 capitalize bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-800/40 dark:text-slate-300 dark:border-slate-700">{s.type}</Badge>
                        </TableCell>
                        <TableCell className="text-[13px] text-muted-foreground">{s.provider || '—'}</TableCell>
                        <TableCell>
                          {isGateway ? (
                            <span className="inline-flex items-center gap-1 text-[11px]">
                              {webhookConfigured ? (
                                <><Webhook className="h-3 w-3 text-emerald-600" /> <span className="text-emerald-700 dark:text-emerald-400">configured</span></>
                              ) : (
                                <><Webhook className="h-3 w-3 text-red-500" /> <span className="text-red-600 dark:text-red-400">not configured</span></>
                              )}
                            </span>
                          ) : (
                            <span className="text-[11px] text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          {s.active ? (
                            <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-900 text-[10px] h-5 px-1.5">active</Badge>
                          ) : (
                            <Badge variant="outline" className="bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/40 dark:text-slate-400 dark:border-slate-700 text-[10px] h-5 px-1.5">inactive</Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      </div>

      {/* 5. WhatsApp & Consent */}
      <div className="rounded-lg border bg-card">
        <PanelHeader icon={MessageSquare} title="WhatsApp & Consent" description="Messaging templates and consent status for fee reminders." />
        <div className="divide-y">
          <div className="px-4 py-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="rounded-md border px-3 py-2.5">
                <p className="text-[11px] text-muted-foreground">Message templates</p>
                <p className="text-lg font-semibold mt-0.5 tabular-nums">{templatesCount}</p>
              </div>
              <div className="rounded-md border px-3 py-2.5">
                <p className="text-[11px] text-muted-foreground">Consent policy</p>
                <p className="text-[13px] font-medium mt-0.5">Opt-in required</p>
              </div>
              <div className="rounded-md border px-3 py-2.5">
                <p className="text-[11px] text-muted-foreground">Send without consent</p>
                <p className="text-[13px] font-medium mt-0.5 text-red-600 dark:text-red-400">Blocked</p>
              </div>
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="rounded-md border bg-muted/30 px-3 py-2 text-xs flex items-start gap-2">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 mt-0.5 text-muted-foreground" />
              <span className="text-muted-foreground">
                Every message requires prior consent. Students can opt out at any time. Reminders, receipts and
                promise-to-pay replies are all logged in the Messages view.
              </span>
            </div>
          </div>
          <div className="px-4 py-3">
            <a href="?view=messages" className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400 hover:underline font-medium">
              Manage templates in Messages view <ArrowRight className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </div>

      {/* 6. Data Retention */}
      <div className="rounded-lg border bg-card">
        <PanelHeader icon={Database} title="Data Retention" description="How long records are kept before automatic purge." />
        <div className="px-4 py-3 space-y-2">
          <div className="flex items-center justify-between rounded-md border px-3 py-2.5">
            <div>
              <p className="text-[13px] font-medium">Current retention period</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">Audit logs and soft-deleted records are purged after this period.</p>
            </div>
            <p className="text-base font-semibold tabular-nums">{org.retentionDays} <span className="text-xs font-normal text-muted-foreground">days</span></p>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Adjust this value in the Organization form above. Changes apply to newly created records going forward.
          </p>
        </div>
      </div>

      {/* 7. Data Export */}
      <div className="rounded-lg border bg-card">
        <PanelHeader icon={Download} title="Data Export" description="Download a CSV of your audit log, or request a full export." />
        <div className="divide-y">
          <div className="px-4 py-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-md border px-3 py-2.5">
              <div className="min-w-0">
                <p className="text-[13px] font-medium">Export audit log</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">Download every recorded action as a CSV file.</p>
              </div>
              <Button variant="outline" size="sm" className="gap-1.5 shrink-0 h-8 text-xs" onClick={exportAuditCsv}>
                <Download className="h-3.5 w-3.5" /> Export audit log
              </Button>
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="rounded-md border bg-muted/30 px-3 py-2 text-xs flex items-start gap-2">
              <Database className="h-3.5 w-3.5 shrink-0 mt-0.5 text-muted-foreground" />
              <span className="text-muted-foreground">
                A full data export (students, payments, fee ledger, messages) is available on request —
                contact your account manager or email <b className="text-foreground font-medium">support@feematch.in</b>.
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 8. Account Deletion — danger zone, subtle red tint */}
      <div className="rounded-lg border border-red-200 bg-red-50/30 dark:bg-red-950/10 dark:border-red-900">
        <div className="px-4 py-3 border-b border-red-200/60 dark:border-red-900/60">
          <div className="flex items-center gap-2">
            <Trash2 className="h-4 w-4 text-red-700 dark:text-red-400" />
            <div>
              <h2 className="text-sm font-medium text-red-700 dark:text-red-400">Account Deletion</h2>
              <p className="text-[11px] text-muted-foreground mt-0.5">Permanently remove this organization. This action cannot be undone.</p>
            </div>
          </div>
        </div>
        <div className="px-4 py-3 space-y-3">
          <div className="rounded-md border border-red-200/70 bg-red-50/40 dark:bg-red-950/20 dark:border-red-900/60 px-3 py-2 text-xs flex items-start gap-2">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-red-600" />
            <span className="text-red-900 dark:text-red-300">
              Deleting the organization soft-deletes all associated data and starts a{' '}
              <b className="font-semibold tabular-nums">{org.retentionDays}</b>-day retention timer.
              After the timer expires, data is permanently purged. This is disabled in the demo.
            </span>
          </div>
          <div className="flex justify-end">
            <AlertDialog open={deleteOpen} onOpenChange={(o) => { setDeleteOpen(o); if (!o) setConfirmText('') }}>
              <Button variant="destructive" size="sm" className="gap-1.5 h-8 text-xs" onClick={() => setDeleteOpen(true)}>
                <Trash2 className="h-3.5 w-3.5" /> Delete organization
              </Button>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete “{org.name}”?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This will soft-delete the organization and all its data, then start a <b className="tabular-nums">{org.retentionDays}</b>-day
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
                    className="h-8 text-xs"
                    autoComplete="off"
                  />
                </div>
                <AlertDialogFooter>
                  <AlertDialogCancel className="h-8 text-xs">Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={handleDeleteConfirm}
                    disabled={!canDelete}
                    className={cn('h-8 text-xs', !canDelete && 'opacity-50 pointer-events-none')}
                  >
                    Delete organization
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>
      </div>

      {/* 9. Subscription */}
      <div className="rounded-lg border bg-card">
        <PanelHeader icon={Crown} title="Subscription" description="Current plan and usage limits." />
        <div className="px-4 py-3">
          {subscription ? (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              <div className="rounded-md border px-3 py-2.5">
                <p className="text-[11px] text-muted-foreground">Plan</p>
                <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                  <Badge variant="outline" className={cn('text-[10px] h-5 px-1.5 capitalize', planBadgeClass(subscription.plan))}>{subscription.plan}</Badge>
                  <Badge variant="outline" className={cn('text-[10px] h-5 px-1.5 capitalize', subscription.status === 'active' ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-900' : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/40 dark:text-slate-400 dark:border-slate-700')}>{subscription.status}</Badge>
                </div>
              </div>
              <div className="rounded-md border px-3 py-2.5">
                <p className="text-[11px] text-muted-foreground">Student seats</p>
                <p className="text-lg font-semibold mt-0.5 tabular-nums">{subscription.studentSeats}</p>
              </div>
              <div className="rounded-md border px-3 py-2.5">
                <p className="text-[11px] text-muted-foreground">Message quota</p>
                <p className="text-lg font-semibold mt-0.5 tabular-nums">{subscription.messageQuota}</p>
              </div>
              <div className="rounded-md border px-3 py-2.5">
                <p className="text-[11px] text-muted-foreground">Period ends</p>
                <p className="text-[13px] font-medium mt-1 tabular-nums">{subscription.currentPeriodEnd ? fmtDate(subscription.currentPeriodEnd) : '—'}</p>
              </div>
            </div>
          ) : (
            <EmptyState icon={Crown} title="No subscription" description="Contact support to set up a plan." />
          )}
        </div>
      </div>
    </div>
  )
}
