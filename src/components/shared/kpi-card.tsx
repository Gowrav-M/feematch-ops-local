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
    default: 'text-muted-foreground',
    emerald: 'text-emerald-600',
    amber: 'text-amber-600',
    red: 'text-red-600',
    blue: 'text-blue-600',
  }
  return (
    <Card className="overflow-hidden">
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide truncate">{label}</p>
            <p className="text-2xl font-semibold mt-1 tabular-nums">{value}</p>
            {hint && <p className="text-xs text-muted-foreground mt-0.5 truncate">{hint}</p>}
            {delta && (
              <p className={cn('text-xs font-medium mt-1 flex items-center gap-1', deltaPositive ? 'text-emerald-600' : 'text-red-600')}>
                {deltaPositive ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                {delta}
              </p>
            )}
          </div>
          {Icon && (
            <div className={cn('rounded-lg bg-muted p-2 shrink-0', accentMap[accent || 'default'])}>
              <Icon className="h-4 w-4" />
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
