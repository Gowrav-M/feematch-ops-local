'use client'
import { cn } from '@/lib/utils'
import { statusColor } from '@/lib/api'
import { Badge } from '@/components/ui/badge'

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  return (
    <Badge variant="outline" className={cn('font-medium border capitalize', statusColor(status))}>
      {label || status.replace(/_/g, ' ')}
    </Badge>
  )
}
