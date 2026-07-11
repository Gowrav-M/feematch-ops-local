'use client'
import { cn } from '@/lib/utils'

export function EmptyState({
  icon: Icon, title, description, action, className,
}: {
  icon?: React.ComponentType<{ className?: string }>
  title: string
  description?: string
  action?: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center text-center py-12 px-6', className)}>
      {Icon && (
        <div className="relative mb-4">
          {/* Decorative ring */}
          <div className="absolute inset-0 rounded-full bg-muted/40 scale-150" />
          <div className="absolute inset-0 rounded-full bg-muted/20 scale-[2]" />
          {/* Icon */}
          <div className="relative rounded-full bg-background border-2 border-muted p-3 shadow-sm">
            <Icon className="h-6 w-6 text-muted-foreground" />
          </div>
        </div>
      )}
      <h3 className="text-sm font-semibold">{title}</h3>
      {description && <p className="text-sm text-muted-foreground mt-1 max-w-sm leading-relaxed">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function LoadingState({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-12 rounded-md bg-muted/60 animate-pulse" />
      ))}
    </div>
  )
}

/** Shimmer skeleton — gradient sweep effect, more polished than pulse. */
export function ShimmerSkeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-md bg-muted/60',
        className
      )}
    >
      <div
        className="absolute inset-0 -translate-x-full animate-[shimmer_1.5s_infinite] bg-gradient-to-r from-transparent via-white/20 to-transparent dark:via-white/5"
      />
    </div>
  )
}

/** Card grid skeleton — for KPI cards and dashboard widgets. */
export function CardSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rounded-lg border p-4 space-y-2">
          <ShimmerSkeleton className="h-3 w-20" />
          <ShimmerSkeleton className="h-7 w-24" />
          <ShimmerSkeleton className="h-3 w-16" />
        </div>
      ))}
    </div>
  )
}

/** Table skeleton — rows with varying widths to mimic real data. */
export function TableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="space-y-1">
      {/* Header */}
      <div className="flex gap-2 pb-2 border-b">
        {Array.from({ length: cols }).map((_, i) => (
          <ShimmerSkeleton key={i} className="h-4 flex-1" />
        ))}
      </div>
      {/* Rows */}
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex gap-2 py-2">
          {Array.from({ length: cols }).map((_, c) => (
            <ShimmerSkeleton
              key={c}
              className={cn('h-4', c === 0 ? 'w-24' : c === 1 ? 'w-32' : c === 2 ? 'w-20' : 'flex-1')}
            />
          ))}
        </div>
      ))}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-6">
      <div className="rounded-full bg-red-100 p-3 mb-3">
        <svg className="h-6 w-6 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
      </div>
      <h3 className="text-sm font-semibold text-red-700">Something went wrong</h3>
      <p className="text-sm text-muted-foreground mt-1 max-w-sm">{message}</p>
      {onRetry && (
        <button onClick={onRetry} className="mt-4 text-sm font-medium text-primary hover:underline">Try again</button>
      )}
    </div>
  )
}
