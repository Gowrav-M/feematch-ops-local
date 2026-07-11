'use client'
import { useEffect, useState, useCallback } from 'react'
import { api, type SessionInfo, type ViewKey, type Role } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  LayoutDashboard, GitCompareArrows, CreditCard, Users, BookOpen,
  Upload, MessageSquare, FileBarChart, ScrollText, Settings as SettingsIcon,
  Menu, ChevronDown, ChevronRight, ShieldCheck, Building2, Crown, Eye, Calculator, CheckSquare,
  Search, Activity,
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
import { LogoFull, LogoMark } from '@/components/shared/logo'

interface NavItem { key: ViewKey; label: string; icon: React.ComponentType<{ className?: string }> }
interface NavGroup { label: string; items: NavItem[] }

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Operations',
    items: [
      { key: 'overview', label: 'Overview', icon: LayoutDashboard },
      { key: 'reconciliation', label: 'Reconciliation', icon: GitCompareArrows },
      { key: 'payments', label: 'Payments', icon: CreditCard },
      { key: 'fee-ledger', label: 'Fee Ledger', icon: BookOpen },
    ],
  },
  {
    label: 'People',
    items: [
      { key: 'students', label: 'Students', icon: Users },
    ],
  },
  {
    label: 'Communication',
    items: [
      { key: 'messages', label: 'Messages', icon: MessageSquare },
    ],
  },
  {
    label: 'Data',
    items: [
      { key: 'imports', label: 'Imports', icon: Upload },
      { key: 'reports', label: 'Reports', icon: FileBarChart },
      { key: 'analytics', label: 'Analytics', icon: Activity },
      { key: 'audit', label: 'Audit Log', icon: ScrollText },
    ],
  },
  {
    label: 'Administration',
    items: [
      { key: 'settings', label: 'Settings', icon: SettingsIcon },
    ],
  },
]

const ALL_NAV_ITEMS = NAV_GROUPS.flatMap(g => g.items)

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

  useEffect(() => {
    let gPressed = false
    let gTimer: ReturnType<typeof setTimeout> | null = null
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCmdOpen(o => !o)
        return
      }
      const target = e.target as HTMLElement
      const isTyping = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable || target.getAttribute('role') === 'combobox'
      if (isTyping) return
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
    <nav className="flex flex-col gap-4 px-3 py-4 flex-1 overflow-y-auto">
      {NAV_GROUPS.map(group => (
        <div key={group.label}>
          <p className="px-2 mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70">{group.label}</p>
          <div className="flex flex-col gap-px">
            {group.items.map(item => {
              const active = currentView === item.key
              return (
                <button
                  key={item.key}
                  onClick={() => { onNavigate(item.key); setMobileOpen(false) }}
                  className={cn(
                    'relative flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors',
                    active
                      ? 'bg-secondary text-foreground'
                      : 'text-muted-foreground hover:bg-secondary/60 hover:text-foreground'
                  )}
                >
                  {active && (
                    <span className="absolute left-0 top-1/2 -translate-y-1/2 h-4 w-0.5 rounded-r-full bg-foreground" />
                  )}
                  <item.icon className={cn('h-4 w-4 shrink-0', active ? 'text-foreground' : 'text-muted-foreground/70')} />
                  <span>{item.label}</span>
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </nav>
  )

  const currentViewLabel = ALL_NAV_ITEMS.find(n => n.key === currentView)?.label || currentView

  return (
    <div className="min-h-screen flex flex-col bg-background">
      {/* Top bar — no decorative gradient */}
      <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <div className="flex h-12 items-center gap-3 px-4">
          {/* Mobile menu */}
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="md:hidden h-8 w-8">
                <Menu className="h-4 w-4" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-64 p-0">
              <div className="flex h-12 items-center border-b px-4">
                <LogoFull />
              </div>
              {navContent}
            </SheetContent>
          </Sheet>

          {/* Logo — compact on mobile, full on desktop */}
          <div className="md:hidden">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <LogoMark className="h-4 w-4" />
            </div>
          </div>
          <div className="hidden md:block">
            <LogoFull />
          </div>

          {/* Right-aligned actions */}
          <div className="ml-auto flex items-center gap-1.5">
            {session.isDemo && (
              <Badge variant="outline" className="hidden sm:inline-flex bg-amber-50 text-amber-700 border-amber-200 text-[10px] font-medium px-1.5 h-5">
                Demo
              </Badge>
            )}

            {/* Command palette trigger — minimal */}
            <button
              onClick={() => setCmdOpen(true)}
              className="hidden md:flex items-center gap-2 rounded-md border bg-muted/40 px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors h-8"
              aria-label="Search (Cmd+K)"
            >
              <Search className="h-3.5 w-3.5" />
              <kbd className="font-mono text-[10px]">⌘K</kbd>
            </button>

            <NotificationsBell onNavigate={onNavigate} />
            <ThemeToggle />

            {/* Org switcher */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  className="flex items-center gap-1.5 rounded-md border bg-card px-2 py-1 text-xs font-medium hover:bg-muted transition-colors h-8 max-w-[180px]"
                  disabled={switching}
                >
                  <Building2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{session.organizationName}</span>
                  <ChevronDown className="h-3 w-3 opacity-50 shrink-0" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="text-[10px] text-muted-foreground uppercase tracking-wider">Switch organization</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {session.memberships.map(m => (
                  <DropdownMenuItem
                    key={m.organizationId}
                    onClick={() => switchOrg(m.organizationId)}
                    className={cn('gap-2 py-1.5', m.organizationId === session.organizationId && 'bg-muted')}
                  >
                    <Building2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium truncate">{m.organizationName}</p>
                      <p className="text-[10px] text-muted-foreground flex items-center gap-1">
                        {m.isDemo && <span className="text-amber-600">Demo</span>}
                        <span className="capitalize">{m.role.replace('_', '-')}</span>
                      </p>
                    </div>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Role + user menu */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  className="flex items-center gap-1.5 rounded-md hover:bg-muted transition-colors h-8 px-1.5"
                  disabled={switching}
                >
                  <div className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground text-[10px] font-semibold">
                    {session.userName.charAt(0).toUpperCase()}
                  </div>
                  <ChevronDown className="h-3 w-3 opacity-50" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <div className="px-2 py-2 border-b">
                  <p className="text-sm font-medium">{session.userName}</p>
                  <p className="text-[11px] text-muted-foreground">{session.userEmail}</p>
                  <div className="flex items-center gap-1 mt-1">
                    <currentRoleMeta.icon className="h-3 w-3 text-muted-foreground" />
                    <span className="text-[11px] text-muted-foreground">{currentRoleMeta.label}</span>
                  </div>
                </div>
                <DropdownMenuLabel className="text-[10px] text-muted-foreground uppercase tracking-wider">Act as role (demo)</DropdownMenuLabel>
                {ROLES.map(r => (
                  <DropdownMenuItem
                    key={r.role}
                    onClick={() => switchRole(r.role)}
                    className={cn('gap-2 py-1.5', r.role === session.role && 'bg-muted')}
                  >
                    <r.icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <div>
                      <p className="text-xs font-medium">{r.label}</p>
                      <p className="text-[10px] text-muted-foreground">{r.desc}</p>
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
        <aside className="hidden md:flex w-56 shrink-0 flex-col border-r bg-card">
          {navContent}
          <div className="px-3 py-3 border-t">
            <p className="text-[10px] text-muted-foreground/70 leading-relaxed">
              Bank statements & gateway webhooks confirm payments. Screenshots are evidence, not proof.
            </p>
          </div>
        </aside>

        {/* Main content */}
        <main className="flex-1 min-w-0 flex flex-col">
          {/* Page header — integrated breadcrumb + context */}
          <div className="border-b bg-background px-6 py-3">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{session.organizationName}</span>
              <ChevronRight className="h-3 w-3" />
              <span>{currentViewLabel}</span>
            </div>
          </div>
          <div className="flex-1 px-6 py-6 max-w-[1400px] w-full mx-auto">
            <div key={currentView} className="animate-in fade-in duration-150">
              {children}
            </div>
          </div>
          <footer className="mt-auto border-t bg-background">
            <div className="max-w-[1400px] mx-auto px-6 py-3 flex items-center justify-between text-[11px] text-muted-foreground">
              <span>FeeMatch Ops — Fee reconciliation for coaching institutes</span>
              <span className="hidden sm:flex items-center gap-3">
                <span>Asia/Kolkata · INR</span>
              </span>
            </div>
          </footer>
        </main>
      </div>

      {/* Command palette */}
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
