'use client'
import { useEffect, useState, useMemo } from 'react'
import {
  CommandDialog, CommandEmpty, CommandGroup, CommandInput,
  CommandItem, CommandList, CommandSeparator, CommandShortcut,
} from '@/components/ui/command'
import {
  LayoutDashboard, GitCompareArrows, CreditCard, Users, BookOpen,
  Upload, MessageSquare, FileBarChart, ScrollText, Settings as SettingsIcon,
  Search, ArrowRight, Zap, Bell, Plus, FileDown, RefreshCw,
} from 'lucide-react'
import type { ViewKey } from '@/lib/api'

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

export function CommandPalette({ open, onOpenChange, onNavigate, onAction }: Props) {
  const handleNav = (v: ViewKey) => {
    onNavigate(v)
    onOpenChange(false)
  }
  const handleAction = (id: string) => {
    onAction?.(id)
    onOpenChange(false)
  }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder="Type a command or search…" />
      <CommandList>
        <CommandEmpty>No results found.</CommandEmpty>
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
            <p className="flex items-center gap-1.5"><Search className="h-3 w-3" /> Type to filter navigation and actions.</p>
          </div>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}
