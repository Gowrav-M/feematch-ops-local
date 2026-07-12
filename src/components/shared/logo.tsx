'use client'

/**
 * FeeMatch Ops Logo
 * Two interlocking brackets converging into a single link point.
 * Represents: two records (payment + student) becoming one confirmed match.
 * The center dot is the "match" — the moment of verification.
 */

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      {/* Left bracket — incoming payment */}
      <path d="M3 5 L3 19 L8 19" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      {/* Right bracket — student record */}
      <path d="M21 5 L21 19 L16 19" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      {/* Convergence lines */}
      <path d="M8 12 L11 12 M16 12 L13 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      {/* Match point */}
      <circle cx="12" cy="12" r="2" fill="currentColor" />
      <circle cx="12" cy="12" r="3.5" stroke="currentColor" strokeWidth="0.8" opacity="0.4" fill="none" />
    </svg>
  )
}

export function LogoFull({ className, onDark = false }: { className?: string; onDark?: boolean }) {
  return (
    <div className={`flex items-center gap-2.5 ${className || ''}`}>
      <div className={`flex h-7 w-7 items-center justify-center rounded-md ${onDark ? 'bg-white/10 text-white' : 'bg-primary text-primary-foreground'} shrink-0`}>
        <LogoMark className="h-4 w-4" />
      </div>
      <div className="flex items-baseline gap-px leading-none">
        <span className={`text-[13px] font-semibold tracking-tight ${onDark ? 'text-white' : 'text-foreground'}`}>FeeMatch</span>
        <span className={`text-[13px] font-normal tracking-tight ${onDark ? 'text-white/60' : 'text-muted-foreground'}`}>Ops</span>
      </div>
    </div>
  )
}
