'use client'
import { cn } from '@/lib/utils'

/**
 * Empty state — clean, no decorative rings or AI-art patterns.
 * Simple icon in a muted circle, clear title, helpful description, optional action.
 */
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
    <div className={cn('flex flex-col items-center justify-center text-center py-10 px-6', className)}>
      {Icon && (
        <div className="rounded-md bg-muted p-2.5 mb-3">
          <Icon className="h-5 w-5 text-muted-foreground" />
        </div>
      )}
      <h3 className="text-sm font-medium">{title}</h3>
      {description && <p className="text-xs text-muted-foreground mt-1 max-w-sm leading-relaxed">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

export function LoadingState({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-10 rounded-md bg-muted/50 animate-pulse" />
      ))}
    </div>
  )
}

/** Shimmer skeleton — gradient sweep effect. */
export function ShimmerSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn('relative overflow-hidden rounded-md bg-muted/50', className)}>
      <div className="absolute inset-0 -translate-x-full animate-[shimmer_1.5s_infinite] bg-gradient-to-r from-transparent via-white/20 to-transparent dark:via-white/5" />
    </div>
  )
}

/** Card grid skeleton. */
export function CardSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rounded-lg border px-4 py-3 space-y-2">
          <ShimmerSkeleton className="h-3 w-20" />
          <ShimmerSkeleton className="h-6 w-24" />
          <ShimmerSkeleton className="h-3 w-16" />
        </div>
      ))}
    </div>
  )
}

/** Table skeleton. */
export function TableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="space-y-px">
      <div className="flex gap-3 pb-2 border-b">
        {Array.from({ length: cols }).map((_, i) => (
          <ShimmerSkeleton key={i} className="h-3 flex-1" />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex gap-3 py-2.5 border-b border-border/40">
          {Array.from({ length: cols }).map((_, c) => (
            <ShimmerSkeleton
              key={c}
              className={cn('h-3.5', c === 0 ? 'w-24' : c === 1 ? 'w-32' : c === 2 ? 'w-20' : 'flex-1')}
            />
          ))}
        </div>
      ))}
    </div>
  )
}

/**
 * Error state — clear, actionable, not alarming.
 * Uses a muted icon, not a bright red circle.
 */
export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-6">
      <div className="rounded-md bg-red-50 dark:bg-red-950/30 p-2.5 mb-3">
        <svg className="h-5 w-5 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
      </div>
      <h3 className="text-sm font-medium text-red-700 dark:text-red-400">Something went wrong</h3>
      <p className="text-xs text-muted-foreground mt-1 max-w-sm">{message}</p>
      {onRetry && (
        <button onClick={onRetry} className="mt-3 text-xs font-medium text-foreground underline underline-offset-2 hover:text-muted-foreground transition-colors">
          Try again
        </button>
      )}
    </div>
  )
}
