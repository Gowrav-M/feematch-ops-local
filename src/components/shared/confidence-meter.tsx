'use client'
import { cn } from '@/lib/utils'

export function ConfidenceMeter({ score, size = 64 }: { score: number; size?: number }) {
  const radius = (size - 8) / 2
  const circ = 2 * Math.PI * radius
  const offset = circ - (score / 100) * circ
  const color = score >= 80 ? '#059669' : score >= 60 ? '#d97706' : score >= 40 ? '#ea580c' : '#dc2626'
  const label = score >= 80 ? 'High' : score >= 60 ? 'Medium' : score >= 40 ? 'Low' : 'Weak'
  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="currentColor" strokeWidth={4} className="text-muted" />
        <circle
          cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={color} strokeWidth={4}
          strokeDasharray={circ} strokeDashoffset={offset} strokeLinecap="round"
          className="transition-all duration-500"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-sm font-bold tabular-nums leading-none" style={{ color }}>{score}</span>
        <span className="text-[8px] text-muted-foreground uppercase mt-0.5 font-medium">{label}</span>
      </div>
    </div>
  )
}

export function ConfidencePill({ score }: { score: number }) {
  const color = score >= 80 ? 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400'
    : score >= 60 ? 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400'
    : score >= 40 ? 'bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-950/40 dark:text-orange-400'
    : 'bg-red-100 text-red-800 border-red-200 dark:bg-red-950/40 dark:text-red-400'
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold tabular-nums', color)}>
      {score}%
    </span>
  )
}

/**
 * ConfidenceBandPill — Checkpoint 4B.
 * Displays a confidence band (verified/high/medium/low/conflicting) instead
 * of a numeric percentage. A score is a deterministic ranking score, NOT a
 * statistical probability.
 */
export function ConfidenceBandPill({ band }: { band: 'verified' | 'high' | 'medium' | 'low' | 'conflicting' }) {
  const config = {
    verified: { color: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400', label: 'Verified' },
    high: { color: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400', label: 'High' },
    medium: { color: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400', label: 'Medium' },
    low: { color: 'bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-950/40 dark:text-slate-400', label: 'Low' },
    conflicting: { color: 'bg-red-100 text-red-800 border-red-200 dark:bg-red-950/40 dark:text-red-400', label: 'Conflicting' },
  }
  const { color, label } = config[band]
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold', color)}>
      {label}
    </span>
  )
}
