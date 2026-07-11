'use client'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import {
  CheckCircle2, Clock, AlertTriangle, XCircle, Info,
  Copy, RotateCcw, Ban, Send, Eye, EyeOff, MinusCircle,
} from 'lucide-react'

/**
 * Status badge system — communicates status via color + icon + label.
 * Never relies on color alone. Each status has a defined semantic meaning.
 */

interface StatusConfig {
  label: string
  icon: React.ComponentType<{ className?: string }>
  classes: string
}

const STATUS_MAP: Record<string, StatusConfig> = {
  // Payment / match statuses
  matched: { label: 'Matched', icon: CheckCircle2, classes: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-900' },
  confirmed: { label: 'Confirmed', icon: CheckCircle2, classes: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-900' },
  paid: { label: 'Paid', icon: CheckCircle2, classes: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-900' },
  delivered: { label: 'Delivered', icon: CheckCircle2, classes: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-900' },
  read: { label: 'Read', icon: CheckCircle2, classes: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-900' },
  resolved: { label: 'Resolved', icon: CheckCircle2, classes: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-900' },
  granted: { label: 'Granted', icon: CheckCircle2, classes: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-900' },

  // Partial / pending
  partial: { label: 'Partial', icon: Clock, classes: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-900' },
  pending: { label: 'Pending', icon: Clock, classes: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-900' },
  queued: { label: 'Queued', icon: Clock, classes: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/40 dark:text-slate-400 dark:border-slate-700' },
  sent: { label: 'Sent', icon: Send, classes: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-900' },
  in_progress: { label: 'In progress', icon: Clock, classes: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-900' },
  due: { label: 'Due', icon: Clock, classes: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-900' },
  processing: { label: 'Processing', icon: Clock, classes: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-900' },

  // Overdue / unresolved / failed
  overdue: { label: 'Overdue', icon: AlertTriangle, classes: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-400 dark:border-red-900' },
  unresolved: { label: 'Unresolved', icon: AlertTriangle, classes: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-400 dark:border-orange-900' },
  open: { label: 'Open', icon: AlertTriangle, classes: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-400 dark:border-red-900' },
  failed: { label: 'Failed', icon: XCircle, classes: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-400 dark:border-red-900' },
  denied: { label: 'Denied', icon: XCircle, classes: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-400 dark:border-red-900' },

  // Severity
  critical: { label: 'Critical', icon: AlertTriangle, classes: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-400 dark:border-red-900' },
  high: { label: 'High', icon: AlertTriangle, classes: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-400 dark:border-orange-900' },
  medium: { label: 'Medium', icon: Clock, classes: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-900' },
  low: { label: 'Low', icon: Info, classes: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/40 dark:text-slate-400 dark:border-slate-700' },

  // Neutral
  draft: { label: 'Draft', icon: MinusCircle, classes: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/40 dark:text-slate-400 dark:border-slate-700' },
  waived: { label: 'Waived', icon: Ban, classes: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/40 dark:text-slate-400 dark:border-slate-700' },
  closed: { label: 'Closed', icon: CheckCircle2, classes: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/40 dark:text-slate-400 dark:border-slate-700' },
  opted_out: { label: 'Opted out', icon: EyeOff, classes: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/40 dark:text-slate-400 dark:border-slate-700' },
  split: { label: 'Split', icon: Copy, classes: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-900' },

  // Duplicate / refund
  duplicate: { label: 'Duplicate', icon: Copy, classes: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-400 dark:border-purple-900' },
  refund: { label: 'Refund', icon: RotateCcw, classes: 'bg-pink-50 text-pink-700 border-pink-200 dark:bg-pink-950/40 dark:text-pink-400 dark:border-pink-900' },
  refunded: { label: 'Refunded', icon: RotateCcw, classes: 'bg-pink-50 text-pink-700 border-pink-200 dark:bg-pink-950/40 dark:text-pink-400 dark:border-pink-900' },
  unmatched: { label: 'Unmatched', icon: Clock, classes: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-900' },
}

export function StatusBadge({ status, label, size = 'default' }: { status: string; label?: string; size?: 'default' | 'sm' }) {
  const config = STATUS_MAP[status] || STATUS_MAP.neutral || { label: status, icon: Info, classes: 'bg-slate-100 text-slate-600 border-slate-200' }
  const Icon = config.icon
  return (
    <Badge
      variant="outline"
      className={cn(
        'inline-flex items-center gap-1 font-medium border gap-1',
        size === 'sm' ? 'text-[10px] px-1.5 py-0 h-5' : 'text-[11px] px-2 py-0.5 h-6',
        config.classes
      )}
    >
      <Icon className={size === 'sm' ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
      <span className="capitalize">{label || config.label}</span>
    </Badge>
  )
}

/** Compact status dot — for table rows where space is limited */
export function StatusDot({ status }: { status: string }) {
  const config = STATUS_MAP[status]
  if (!config) return null
  const colorClass = config.classes.match(/text-(\w+-\d+)/)?.[0] || 'text-slate-600'
  return (
    <span className="inline-flex items-center gap-1.5 text-xs">
      <span className={cn('h-1.5 w-1.5 rounded-full', colorClass.replace('text-', 'bg-'))} />
      <span className="capitalize text-muted-foreground">{config.label}</span>
    </span>
  )
}
