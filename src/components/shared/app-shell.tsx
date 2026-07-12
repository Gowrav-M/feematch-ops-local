'use client'
import { useEffect, useState, useCallback } from 'react'
import { useIsMobile } from '@/hooks/use-mobile'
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
  Sheet, SheetContent, SheetTrigger, SheetHeader, SheetTitle, SheetDescription,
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
    items: [{ key: 'students', label: 'Students', icon: Users }],
  },
  {
    label: 'Communication',
    items: [{ key: 'messages', label: 'Messages', icon: MessageSquare }],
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
    items: [{ key: 'settings', label: 'Settings', icon: SettingsIcon }],
  },
]

const ALL_NAV_ITEMS = NAV_GROUPS.flatMap(g => g.items)

const ROLES: { role: Role; label: string; desc: string }[] = [
  { role: 'owner', label: 'Owner', desc: 'Full access incl. billing & deletion' },
  { role: 'admin', label: 'Admin', desc: 'Manage org, members, settings' },
  { role: 'accountant', label: 'Accountant', desc: 'Confirm matches, import, post fees' },
  { role: 'reviewer', label: 'Reviewer', desc: 'Confirm/reject, resolve exceptions' },
  { role: 'read_only', label: 'Read-only', desc: 'View only — no changes' },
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
  const isMobile = useIsMobile()
  const [switching, setSwitching] = useState(false)
  const [cmdOpen, setCmdOpen] = useState(false)

  useEffect(() => {
    let gPressed = false
    let gTimer: ReturnType<typeof setTimeout> | null = null
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault(); setCmdOpen(o => !o); return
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
        const map: Record<string, ViewKey> = { o: 'overview', r: 'reconciliation', p: 'payments', s: 'students', f: 'fee-ledger', i: 'imports', m: 'messages', b: 'reports', a: 'audit', n: 'analytics' }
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
      window.location.reload()
    } catch (e) { console.error(e) } finally { setSwitching(false) }
  }, [])

  const switchRole = useCallback(async (role: Role) => {
    setSwitching(true)
    try {
      await api('/api/session', { method: 'POST', body: JSON.stringify({ role }) })
      window.location.reload()
    } catch (e) { console.error(e) } finally { setSwitching(false) }
  }, [])

  const currentViewLabel = ALL_NAV_ITEMS.find(n => n.key === currentView)?.label || currentView
  const currentRole = ROLES.find(r => r.role === session.role)

  const navContent = (onDark = false) => (
    <nav className="flex flex-col gap-3 px-2 py-3 flex-1 overflow-y-auto">
      {NAV_GROUPS.map(group => (
        <div key={group.label}>
          <p className={cn('px-2.5 mb-1 text-[9px] font-semibold uppercase tracking-[0.1em]', onDark ? 'text-white/30' : 'text-muted-foreground/50')}>{group.label}</p>
          <div className="flex flex-col gap-px">
            {group.items.map(item => {
              const active = currentView === item.key
              return (
                <button
                  key={item.key}
                  onClick={() => { onNavigate(item.key); setMobileOpen(false) }}
                  className={cn(
                    'relative flex items-center gap-2.5 rounded-md px-2.5 py-[7px] text-[13px] font-medium transition-colors',
                    active
                      ? (onDark ? 'bg-white/10 text-white' : 'bg-secondary text-foreground')
                      : (onDark ? 'text-white/60 hover:bg-white/5 hover:text-white/90' : 'text-muted-foreground hover:bg-secondary/60 hover:text-foreground')
                  )}
                >
                  {active && <span className={cn('absolute left-0 top-1/2 -translate-y-1/2 h-5 w-[2px] rounded-r-full', onDark ? 'bg-white' : 'bg-foreground')} />}
                  <item.icon className={cn('h-4 w-4 shrink-0', active ? '' : 'opacity-60')} />
                  <span>{item.label}</span>
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </nav>
  )

  return (
    <div className="min-h-screen flex bg-background">
      {/* Mobile drawer — only rendered on mobile to avoid Radix SSR validation */}
      {isMobile && (
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-64 p-0 border-r-0" style={{ background: 'var(--rail)' }}>
          <SheetHeader className="sr-only">
            <SheetTitle>Navigation Menu</SheetTitle>
            <SheetDescription>Application navigation sidebar</SheetDescription>
          </SheetHeader>
          <div className="flex h-12 items-center border-b" style={{ borderColor: 'var(--rail-border)' }}>
            <div className="px-4"><LogoFull onDark /></div>
          </div>
          {navContent(true)}
        </SheetContent>
      </Sheet>
      )}

      {/* Desktop rail — dark */}
      <aside className="hidden md:flex w-52 shrink-0 flex-col" style={{ background: 'var(--rail)', borderColor: 'var(--rail-border)' }}>
        {/* Logo */}
        <div className="flex h-12 items-center border-b px-3" style={{ borderColor: 'var(--rail-border)' }}>
          <LogoFull onDark />
        </div>
        {/* Nav */}
        {navContent(true)}
        {/* Bottom */}
        <div className="px-3 py-3 border-t" style={{ borderColor: 'var(--rail-border)' }}>
          <p className="text-[9px] leading-relaxed" style={{ color: 'rgba(255,255,255,0.25)' }}>
            Bank statements &amp; gateway webhooks confirm payments. Screenshots are evidence, not proof.
          </p>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 min-w-0 flex flex-col">
        {/* Topbar */}
        <header className="sticky top-0 z-30 flex h-12 items-center gap-3 border-b bg-card px-4">
          {/* Mobile menu */}
          <Button variant="ghost" size="icon" className="md:hidden h-8 w-8" onClick={() => setMobileOpen(true)} aria-label="Open navigation menu">
            <Menu className="h-4 w-4" />
          </Button>

          {/* Breadcrumb */}
          <div className="flex items-center gap-1.5 text-[12px]">
            <span className="font-medium text-foreground truncate max-w-[160px]">{session.organizationName}</span>
            <ChevronRight className="h-3 w-3 text-muted-foreground/50" />
            <span className="text-muted-foreground">{currentViewLabel}</span>
          </div>

          {/* Right */}
          <div className="ml-auto flex items-center gap-1.5">
            {session.isDemo && (
              <Badge variant="outline" className="hidden sm:inline-flex bg-amber-50 text-amber-700 border-amber-200 text-[10px] font-medium px-1.5 h-5">Demo</Badge>
            )}
            <button onClick={() => setCmdOpen(true)} className="hidden md:flex items-center gap-1.5 rounded-md border bg-muted/40 px-2 py-1 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors h-7" aria-label="Search (Cmd+K)">
              <Search className="h-3 w-3" />
              <kbd className="font-mono text-[9px]">⌘K</kbd>
            </button>
            <NotificationsBell onNavigate={onNavigate} />
            <ThemeToggle />

            {/* Org switcher */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex items-center gap-1.5 rounded-md border bg-card px-2 py-1 text-[11px] font-medium hover:bg-muted transition-colors h-7 max-w-[160px]" disabled={switching}>
                  <Building2 className="h-3 w-3 shrink-0 text-muted-foreground" />
                  <span className="truncate">{session.organizationName}</span>
                  <ChevronDown className="h-2.5 w-2.5 opacity-40 shrink-0" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">Switch organization</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {session.memberships.map(m => (
                  <DropdownMenuItem key={m.organizationId} onClick={() => switchOrg(m.organizationId)} className={cn('gap-2 py-1.5', m.organizationId === session.organizationId && 'bg-muted')}>
                    <Building2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium truncate">{m.organizationName}</p>
                      <p className="text-[10px] text-muted-foreground">{m.isDemo && <span className="text-amber-600">Demo · </span>}<span className="capitalize">{m.role.replace('_', '-')}</span></p>
                    </div>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* User menu */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex items-center gap-1.5 rounded-md hover:bg-muted transition-colors h-7 px-1" disabled={switching}>
                  <div className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground text-[9px] font-semibold">{session.userName.charAt(0).toUpperCase()}</div>
                  <ChevronDown className="h-2.5 w-2.5 opacity-40" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <div className="px-2 py-2 border-b">
                  <p className="text-sm font-medium">{session.userName}</p>
                  <p className="text-[11px] text-muted-foreground">{session.userEmail}</p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">{currentRole?.label}</p>
                </div>
                <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">Act as role (demo)</DropdownMenuLabel>
                {ROLES.map(r => (
                  <DropdownMenuItem key={r.role} onClick={() => switchRole(r.role)} className={cn('gap-2 py-1.5', r.role === session.role && 'bg-muted')}>
                    <div className="flex-1">
                      <p className="text-xs font-medium">{r.label}</p>
                      <p className="text-[10px] text-muted-foreground">{r.desc}</p>
                    </div>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Content */}
        <div className="flex-1 px-6 py-5 max-w-[1400px] w-full mx-auto">
          <div key={currentView} className="animate-in fade-in duration-150">
            {children}
          </div>
        </div>

        {/* Footer */}
        <footer className="border-t bg-card px-6 py-2.5">
          <div className="max-w-[1400px] mx-auto flex items-center justify-between text-[10px] text-muted-foreground">
            <span>FeeMatch Ops — Fee reconciliation for coaching institutes</span>
            <span className="hidden sm:inline">Asia/Kolkata · INR</span>
          </div>
        </footer>
      </main>

      <CommandPalette open={cmdOpen} onOpenChange={setCmdOpen} onNavigate={onNavigate} onAction={(a) => { if (a === "new-import") onNavigate("imports"); else if (a === "onboarding") onOpenOnboarding?.() }} />
    </div>
  )
}
