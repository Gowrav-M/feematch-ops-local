'use client'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { TrendingDown, TrendingUp } from 'lucide-react'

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
    default: 'text-muted-foreground bg-muted/60',
    emerald: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/30',
    amber: 'text-amber-600 bg-amber-50 dark:bg-amber-950/30',
    red: 'text-red-600 bg-red-50 dark:bg-red-950/30',
    blue: 'text-blue-600 bg-blue-50 dark:bg-blue-950/30',
  }
  return (
    <Card className="overflow-hidden transition-all duration-200 hover:shadow-md hover:border-muted-foreground/30 hover:-translate-y-0.5">
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide truncate">{label}</p>
            <p className="text-xl lg:text-2xl font-bold mt-1 tabular-nums tracking-tight">{value}</p>
            {hint && <p className="text-[11px] text-muted-foreground mt-0.5 truncate">{hint}</p>}
            {delta && (
              <p className={cn('text-[11px] font-medium mt-1.5 flex items-center gap-1', deltaPositive ? 'text-emerald-600' : 'text-red-600')}>
                {deltaPositive ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                {delta}
              </p>
            )}
          </div>
          {Icon && (
            <div className={cn('rounded-lg p-2 shrink-0 transition-colors', accentMap[accent || 'default'])}>
              <Icon className="h-4 w-4" />
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
