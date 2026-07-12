'use client'
import { useEffect, useState } from 'react'
import {
  CommandDialog, CommandEmpty, CommandGroup, CommandInput,
  CommandItem, CommandList, CommandSeparator, CommandShortcut,
} from '@/components/ui/command'
import {
  LayoutDashboard, GitCompareArrows, CreditCard, Users, BookOpen,
  Upload, MessageSquare, FileBarChart, ScrollText, Settings as SettingsIcon,
  Search, ArrowRight, Zap, Bell, Plus, FileDown, RefreshCw, Hash, Receipt, Activity,
} from 'lucide-react'
import type { ViewKey } from '@/lib/api'
import { api } from '@/lib/api'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  onNavigate: (v: ViewKey) => void
  onAction?: (action: string) => void
}

const NAV_ITEMS: { key: ViewKey; label: string; icon: React.ComponentType<{ className?: string }>; desc: string; shortcut?: string }[] = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard, desc: 'Dashboard & KPIs', shortcut: 'G O' },
  { key: 'reconciliation', label: 'Reconciliation', icon: GitCompareArrows, desc: 'Match payments to students', shortcut: 'G R' },
  { key: 'payments', label: 'Payments', icon: CreditCard, desc: 'All payments', shortcut: 'G P' },
  { key: 'students', label: 'Students', icon: Users, desc: 'Student records', shortcut: 'G S' },
  { key: 'fee-ledger', label: 'Fee Ledger', icon: BookOpen, desc: 'Fee plans & instances', shortcut: 'G F' },
  { key: 'imports', label: 'Imports', icon: Upload, desc: 'Import centre', shortcut: 'G I' },
  { key: 'messages', label: 'Messages', icon: MessageSquare, desc: 'WhatsApp templates', shortcut: 'G M' },
  { key: 'reports', label: 'Reports', icon: FileBarChart, desc: 'Export reports', shortcut: 'G B' },
  { key: 'analytics', label: 'Analytics', icon: Activity, desc: 'Trends & performance', shortcut: 'G N' },
  { key: 'audit', label: 'Audit Log', icon: ScrollText, desc: 'Append-only log', shortcut: 'G A' },
  { key: 'settings', label: 'Settings', icon: SettingsIcon, desc: 'Org & security', shortcut: 'G ,' },
]

const ACTIONS = [
  { id: 'refresh', label: 'Refresh current view', icon: RefreshCw, shortcut: '⌘R' },
  { id: 'new-import', label: 'Start new import', icon: Plus, shortcut: 'N I' },
  { id: 'export-audit', label: 'Export audit log as CSV', icon: FileDown },
  { id: 'notifications', label: 'View notifications', icon: Bell },
  { id: 'onboarding', label: 'Run onboarding wizard', icon: Zap },
]

interface SearchResult {
  payments: { id: string; type: string; label: string; sublabel: string; status: string; studentName?: string }[]
  students: { id: string; type: string; label: string; sublabel: string; active: boolean }[]
  feeInstances: { id: string; type: string; label: string; sublabel: string; status: string }[]
}

export function CommandPalette({ open, onOpenChange, onNavigate, onAction }: Props) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResult | null>(null)
  const [searching, setSearching] = useState(false)

  const handleNav = (v: ViewKey) => { onNavigate(v); onOpenChange(false) }
  const handleAction = (id: string) => { onAction?.(id); onOpenChange(false) }

  // Debounced global search
  useEffect(() => {
    if (!open) { setQuery(''); setResults(null); return }
  }, [open])

  useEffect(() => {
    const q = query.trim()
    if (q.length < 2) { setResults(null); return }
    setSearching(true)
    const timer = setTimeout(() => {
      api<SearchResult>(`/api/search?q=${encodeURIComponent(q)}`)
        .then(setResults)
        .catch(() => setResults(null))
        .finally(() => setSearching(false))
    }, 250)
    return () => clearTimeout(timer)
  }, [query])

  const hasResults = results && (results.payments.length > 0 || results.students.length > 0 || results.feeInstances.length > 0)
  const showSearch = query.trim().length >= 2

  return (
    <>
    {open && (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder="Type a command or search payments, students…" value={query} onValueChange={setQuery} />
      <CommandList>
        <CommandEmpty>{showSearch ? (searching ? 'Searching…' : 'No results found.') : 'No results found.'}</CommandEmpty>

        {/* Global search results */}
        {showSearch && hasResults && (
          <>
            {results!.payments.length > 0 && (
              <CommandGroup heading="Payments">
                {results!.payments.map(p => (
                  <CommandItem
                    key={p.id}
                    value={`payment ${p.label} ${p.sublabel} ${p.id}`}
                    onSelect={() => { onNavigate('payments'); onOpenChange(false) }}
                    className="gap-2"
                  >
                    <CreditCard className="h-4 w-4 text-emerald-600 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <span className="text-sm font-medium">{p.label}</span>
                      {p.studentName && <span className="text-xs text-muted-foreground ml-2">→ {p.studentName}</span>}
                      <span className="block text-xs text-muted-foreground">{p.sublabel}</span>
                    </div>
                    <span className="text-[10px] text-muted-foreground font-mono">{p.id.slice(-6)}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {results!.students.length > 0 && (
              <CommandGroup heading="Students">
                {results!.students.map(s => (
                  <CommandItem
                    key={s.id}
                    value={`student ${s.label} ${s.sublabel} ${s.id}`}
                    onSelect={() => { onNavigate('students'); onOpenChange(false) }}
                    className="gap-2"
                  >
                    <Users className="h-4 w-4 text-blue-600 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <span className="text-sm font-medium">{s.label}</span>
                      {!s.active && <span className="text-[10px] text-amber-600 ml-1">inactive</span>}
                      <span className="block text-xs text-muted-foreground">{s.sublabel}</span>
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {results!.feeInstances.length > 0 && (
              <CommandGroup heading="Fee Instances">
                {results!.feeInstances.map(f => (
                  <CommandItem
                    key={f.id}
                    value={`fee ${f.label} ${f.sublabel} ${f.id}`}
                    onSelect={() => { onNavigate('fee-ledger'); onOpenChange(false) }}
                    className="gap-2"
                  >
                    <BookOpen className="h-4 w-4 text-amber-600 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <span className="text-sm font-medium">{f.label}</span>
                      <span className="block text-xs text-muted-foreground">{f.sublabel}</span>
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            <CommandSeparator />
          </>
        )}

        {/* Default navigation (when not searching) */}
        {!showSearch && (
          <>
            <CommandGroup heading="Navigate">
              {NAV_ITEMS.map(item => (
                <CommandItem key={item.key} value={`${item.label} ${item.desc} navigate`} onSelect={() => handleNav(item.key)} className="gap-2">
                  <item.icon className="h-4 w-4 text-muted-foreground shrink-0" />
                  <div className="flex-1 min-w-0">
                    <span className="text-sm font-medium">{item.label}</span>
                    <span className="text-xs text-muted-foreground ml-2">{item.desc}</span>
                  </div>
                  {item.shortcut && <CommandShortcut>{item.shortcut}</CommandShortcut>}
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandSeparator />
            <CommandGroup heading="Actions">
              {ACTIONS.map(action => (
                <CommandItem key={action.id} value={`${action.label} action`} onSelect={() => handleAction(action.id)} className="gap-2">
                  <action.icon className="h-4 w-4 text-muted-foreground shrink-0" />
                  <span className="text-sm font-medium flex-1">{action.label}</span>
                  {action.shortcut && <CommandShortcut>{action.shortcut}</CommandShortcut>}
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandSeparator />
            <CommandGroup heading="Tips">
              <div className="px-3 py-2 text-xs text-muted-foreground space-y-1">
                <p className="flex items-center gap-1.5"><Zap className="h-3 w-3" /> Press <kbd className="rounded bg-muted px-1 text-[10px] font-mono">⌘K</kbd> anytime to open this palette.</p>
                <p className="flex items-center gap-1.5"><Search className="h-3 w-3" /> Type 2+ characters to search payments, students, and fees.</p>
              </div>
            </CommandGroup>
          </>
        )}
      </CommandList>
    </CommandDialog>
    )}
    </>
  )
}
