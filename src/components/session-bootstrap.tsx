'use client'
import { useEffect, useState } from 'react'
import { GitCompareArrows } from 'lucide-react'

/** Bootstraps a session by calling the session API (which sets the cookie),
 *  then reloads the page so the server component can read it. */
export function SessionBootstrap() {
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    fetch('/api/session', { credentials: 'same-origin' })
      .then(r => { if (!r.ok) throw new Error('session init failed'); return r.json() })
      .then(() => { window.location.reload() })
      .catch(e => setError(e.message))
  }, [])
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-muted/30 p-6">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground mb-4">
        <GitCompareArrows className="h-6 w-6" />
      </div>
      <h1 className="text-lg font-semibold">FeeMatch Ops</h1>
      <p className="text-sm text-muted-foreground mt-1">
        {error ? `Failed to start: ${error}` : 'Starting your session…'}
      </p>
      {!error && (
        <div className="mt-4 h-1.5 w-32 overflow-hidden rounded-full bg-muted">
          <div className="h-full w-1/2 animate-pulse rounded-full bg-primary" />
        </div>
      )}
      {error && (
        <button onClick={() => window.location.reload()} className="mt-4 text-sm font-medium text-primary hover:underline">
          Retry
        </button>
      )}
    </div>
  )
}
