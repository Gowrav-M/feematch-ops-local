'use client'

/**
 * FeeMatch Ops Logo
 *
 * Symbol: Two interlocking brackets representing matching/reconciliation.
 * Clean geometry, works at 16px, monochrome, no gradients.
 */

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Left bracket — represents incoming payment */}
      <path
        d="M4 6 L4 18 L9 18"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Right bracket — represents student record */}
      <path
        d="M20 6 L20 18 L15 18"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Center link — represents the match */}
      <path
        d="M9.5 12 L14.5 12"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      {/* Match dots */}
      <circle cx="9.5" cy="12" r="1.4" fill="currentColor" />
      <circle cx="14.5" cy="12" r="1.4" fill="currentColor" />
    </svg>
  )
}

export function LogoFull({ className }: { className?: string }) {
  return (
    <div className={`flex items-center gap-2 ${className || ''}`}>
      <div className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground shrink-0">
        <LogoMark className="h-4 w-4" />
      </div>
      <div className="flex items-baseline gap-px">
        <span className="text-sm font-semibold tracking-tight">FeeMatch</span>
        <span className="text-sm font-normal text-muted-foreground tracking-tight">Ops</span>
      </div>
    </div>
  )
}
