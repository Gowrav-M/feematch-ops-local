'use client'
import { useEffect, useState, useCallback } from 'react'
import { api, type SessionInfo, type ViewKey, type Role } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  LayoutDashboard, GitCompareArrows, CreditCard, Users, BookOpen,
  Upload, MessageSquare, FileBarChart, ScrollText, Settings as SettingsIcon,
  Menu, X, ChevronDown, ChevronRight, ShieldCheck, Building2, Crown, Eye, Calculator, CheckSquare,
  AlertTriangle, Sparkles, Search, Command as CommandIcon, Activity,
} from 'lucide-react'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sheet, SheetContent, SheetTrigger,
} from '@/components/ui/sheet'
import { NotificationsBell } from '@/components/shared/notifications-bell'
import { CommandPalette } from '@/components/shared/command-palette'
import { ThemeToggle } from '@/components/shared/theme-toggle'

const NAV: { key: ViewKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'reconciliation', label: 'Reconciliation', icon: GitCompareArrows },
  { key: 'payments', label: 'Payments', icon: CreditCard },
  { key: 'students', label: 'Students', icon: Users },
  { key: 'fee-ledger', label: 'Fee Ledger', icon: BookOpen },
  { key: 'imports', label: 'Imports', icon: Upload },
  { key: 'messages', label: 'Messages', icon: MessageSquare },
  { key: 'reports', label: 'Reports', icon: FileBarChart },
  { key: 'analytics', label: 'Analytics', icon: Activity },
  { key: 'audit', label: 'Audit Log', icon: ScrollText },
  { key: 'settings', label: 'Settings', icon: SettingsIcon },
]

const ROLES: { role: Role; label: string; icon: React.ComponentType<{ className?: string }>; desc: string }[] = [
  { role: 'owner', label: 'Owner', icon: Crown, desc: 'Full access incl. billing & deletion' },
  { role: 'admin', label: 'Admin', icon: ShieldCheck, desc: 'Manage org, members, settings' },
  { role: 'accountant', label: 'Accountant', icon: Calculator, desc: 'Confirm matches, import, post fees' },
  { role: 'reviewer', label: 'Reviewer', icon: CheckSquare, desc: 'Confirm/reject matches, resolve exceptions' },
  { role: 'read_only', label: 'Read-only Auditor', icon: Eye, desc: 'View only — no financial changes' },
]

export function AppShell({
  initialSession, children, currentView, onNavigate, onOpenOnboarding,
}: {
  initialSession: SessionInfo
  children: React.ReactNode
  currentView: ViewKey
  onNavigate: (v: ViewKey) => void
  onOpenOnboarding?: () => void
}) {
  const [session, setSession] = useState<SessionInfo>(initialSession)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [switching, setSwitching] = useState(false)
  const [cmdOpen, setCmdOpen] = useState(false)

  // Global keyboard shortcuts: ⌘K / Ctrl+K → command palette; G+key → navigate
  useEffect(() => {
    let gPressed = false
    let gTimer: ReturnType<typeof setTimeout> | null = null
    const handler = (e: KeyboardEvent) => {
      // Command palette
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCmdOpen(o => !o)
        return
      }
      // Ignore when typing in inputs
      const target = e.target as HTMLElement
      const isTyping = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable || target.getAttribute('role') === 'combobox'
      if (isTyping) return
      // G + key navigation
      if (e.key.toLowerCase() === 'g' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        gPressed = true
        if (gTimer) clearTimeout(gTimer)
        gTimer = setTimeout(() => { gPressed = false }, 800)
        return
      }
      if (gPressed) {
        const map: Record<string, ViewKey> = {
          o: 'overview', r: 'reconciliation', p: 'payments', s: 'students',
          f: 'fee-ledger', i: 'imports', m: 'messages', b: 'reports', a: 'audit', n: 'analytics',
        }
        const v = map[e.key.toLowerCase()]
        if (v) { e.preventDefault(); onNavigate(v); gPressed = false; return }
        if (e.key === ',') { e.preventDefault(); onNavigate('settings'); gPressed = false; return }
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onNavigate])

  const switchOrg = useCallback(async (organizationId: string) => {
    setSwitching(true)
    try {
      await api('/api/session', { method: 'POST', body: JSON.stringify({ organizationId }) })
      const fresh = await api<SessionInfo>('/api/session')
      setSession(fresh)
      window.location.reload()
    } catch (e) { console.error(e) } finally { setSwitching(false) }
  }, [])

  const switchRole = useCallback(async (role: Role) => {
    setSwitching(true)
    try {
      await api('/api/session', { method: 'POST', body: JSON.stringify({ role }) })
      const fresh = await api<SessionInfo>('/api/session')
      setSession(fresh)
      window.location.reload()
    } catch (e) { console.error(e) } finally { setSwitching(false) }
  }, [])

  const currentRoleMeta = ROLES.find(r => r.role === session.role)!

  const navContent = (
    <nav className="flex flex-col gap-0.5 px-2 py-3">
      {NAV.map(item => {
        const active = currentView === item.key
        return (
          <button
            key={item.key}
            onClick={() => { onNavigate(item.key); setMobileOpen(false) }}
            className={cn(
              'group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-all',
              active
                ? 'bg-primary/10 text-primary'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            )}
          >
            {/* Active indicator bar */}
            {active && (
              <span className="absolute left-0 top-1/2 -translate-y-1/2 h-6 w-1 rounded-r-full bg-primary transition-all" />
            )}
            <item.icon className={cn('h-4 w-4 shrink-0 transition-transform group-hover:scale-110', active && 'text-primary')} />
            <span>{item.label}</span>
            {active && (
              <span className="ml-auto h-1.5 w-1.5 rounded-full bg-primary" />
            )}
          </button>
        )
      })}
    </nav>
  )

  return (
    <div className="min-h-screen flex flex-col bg-muted/30">
      {/* Top bar */}
      <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 relative">
        {/* Gradient accent line */}
        <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-emerald-500 via-amber-500 to-emerald-500 opacity-60" />
        <div className="flex h-14 items-center gap-3 px-4">
          {/* Mobile menu */}
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="md:hidden">
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 p-0">
              <div className="flex h-14 items-center gap-2 border-b px-4">
                <LogoMark />
                <span className="font-semibold">FeeMatch Ops</span>
              </div>
              {navContent}
            </SheetContent>
          </Sheet>

          <div className="flex items-center gap-2">
            <LogoMark />
            <div className="hidden sm:block">
              <p className="text-sm font-semibold leading-tight">FeeMatch Ops</p>
              <p className="text-[11px] text-muted-foreground leading-tight">Fee reconciliation for coaching institutes</p>
            </div>
          </div>

          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            {session.isDemo && (
              <Badge variant="outline" className="hidden sm:inline-flex bg-amber-50 text-amber-800 border-amber-200 gap-1">
                <Sparkles className="h-3 w-3" /> Demo Data
              </Badge>
            )}

            {/* Command palette trigger */}
            <Button
              variant="ghost"
              size="sm"
              className="hidden md:flex gap-2 h-9 px-2.5 text-muted-foreground hover:text-foreground"
              onClick={() => setCmdOpen(true)}
            >
              <Search className="h-3.5 w-3.5" />
              <span className="text-xs">Search…</span>
              <kbd className="ml-1 rounded bg-muted px-1.5 py-0.5 text-[10px] font-mono font-medium">⌘K</kbd>
            </Button>

            {/* Notifications bell */}
            <NotificationsBell onNavigate={onNavigate} />

            {/* Theme toggle */}
            <ThemeToggle />

            {/* Tenant switcher */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="gap-2 max-w-[200px]" disabled={switching}>
                  <Building2 className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{session.organizationName}</span>
                  <ChevronDown className="h-3.5 w-3.5 opacity-50" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel className="text-xs text-muted-foreground">Switch organization</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {session.memberships.map(m => (
                  <DropdownMenuItem
                    key={m.organizationId}
                    onClick={() => switchOrg(m.organizationId)}
                    className={cn('flex items-start gap-2 py-2', m.organizationId === session.organizationId && 'bg-muted')}
                  >
                    <Building2 className="h-4 w-4 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{m.organizationName}</p>
                      <p className="text-xs text-muted-foreground flex items-center gap-1">
                        {m.isDemo && <Badge variant="outline" className="h-4 px-1 text-[10px]">Demo</Badge>}
                        {m.role}
                      </p>
                    </div>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Role switcher (demo role-play) */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="gap-2" disabled={switching}>
                  <currentRoleMeta.icon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{currentRoleMeta.label}</span>
                  <ChevronDown className="h-3.5 w-3.5 opacity-50" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel className="text-xs text-muted-foreground">Act as role (demo)</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {ROLES.map(r => (
                  <DropdownMenuItem
                    key={r.role}
                    onClick={() => switchRole(r.role)}
                    className={cn('flex items-start gap-2 py-2', r.role === session.role && 'bg-muted')}
                  >
                    <r.icon className="h-4 w-4 mt-0.5 shrink-0" />
                    <div>
                      <p className="text-sm font-medium">{r.label}</p>
                      <p className="text-xs text-muted-foreground">{r.desc}</p>
                    </div>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Desktop sidebar */}
        <aside className="hidden md:flex w-60 shrink-0 flex-col border-r bg-background">
          {navContent}
          <div className="mt-auto p-3">
            <div className="rounded-lg border bg-muted/40 p-3">
              <p className="text-xs font-medium flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                Source of truth
              </p>
              <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
                Bank statements &amp; gateway webhooks confirm payments. Screenshots are evidence, not proof.
              </p>
            </div>
          </div>
        </aside>

        {/* Main content */}
        <main className="flex-1 min-w-0 flex flex-col">
          {/* Breadcrumb bar */}
          <div className="border-b bg-background/50 px-4 md:px-6 py-2">
            <div className="max-w-[1600px] mx-auto flex items-center gap-2 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{session.organizationName}</span>
              <ChevronRight className="h-3 w-3" />
              <span className="capitalize">{NAV.find(n => n.key === currentView)?.label || currentView}</span>
            </div>
          </div>
          <div className="flex-1 p-4 md:p-6 max-w-[1600px] w-full mx-auto">
            {children}
          </div>
          <Footer />
        </main>
      </div>

      {/* Command palette (⌘K) */}
      <CommandPalette
        open={cmdOpen}
        onOpenChange={setCmdOpen}
        onNavigate={onNavigate}
        onAction={(action) => {
          if (action === 'new-import') onNavigate('imports')
          else if (action === 'export-audit') onNavigate('audit')
          else if (action === 'notifications') onNavigate('reconciliation')
          else if (action === 'onboarding') onOpenOnboarding?.()
        }}
      />
    </div>
  )
}

function Footer() {
  return (
    <footer className="mt-auto border-t bg-background">
      <div className="max-w-[1600px] mx-auto px-4 md:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-muted-foreground">
        <p>FeeMatch Ops — multi-tenant fee reconciliation. Tenant-isolated · Audit-logged · Consent-gated.</p>
        <p className="flex items-center gap-3">
          <span>Asia/Kolkata · INR</span>
          <span className="hidden sm:inline">·</span>
          <span className="hidden sm:inline">Screenshots are evidence, not confirmation.</span>
        </p>
      </div>
    </footer>
  )
}

function LogoMark() {
  return (
    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
      <GitCompareArrows className="h-4 w-4" />
    </div>
  )
}
