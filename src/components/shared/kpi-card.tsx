'use client'
import { cn } from '@/lib/utils'

/**
 * Metric card — compact, flat, no decorative effects.
 * Uses tabular numerals for scanable numeric values.
 * Intentionally no hover lift — this is a financial product, not a marketing site.
 */

export function KpiCard({
  label, value, delta, deltaPositive, icon: Icon, hint, accent,
}: {
  label: string
  value: string | number
  delta?: string
  deltaPositive?: boolean
  icon?: React.ComponentType<{ className?: string }>
  hint?: string
  accent?: 'default' | 'emerald' | 'amber' | 'red' | 'blue'
}) {
  const accentMap = {
    default: 'text-muted-foreground',
    emerald: 'text-emerald-600',
    amber: 'text-amber-600',
    red: 'text-red-600',
    blue: 'text-blue-600',
  }
  return (
    <div className="rounded-lg border bg-card px-4 py-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide truncate">{label}</p>
          <p className="text-xl font-semibold mt-1 tabular-nums tracking-tight">{value}</p>
          {hint && <p className="text-[11px] text-muted-foreground mt-0.5 truncate">{hint}</p>}
          {delta && (
            <p className={cn('text-[11px] font-medium mt-1 flex items-center gap-1 tabular-nums', deltaPositive ? 'text-emerald-600' : 'text-red-600')}>
              {delta}
            </p>
          )}
        </div>
        {Icon && (
          <div className={cn('shrink-0', accentMap[accent || 'default'])}>
            <Icon className="h-4 w-4" />
          </div>
        )}
      </div>
    </div>
  )
}
