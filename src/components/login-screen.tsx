'use client'
import { useState } from 'react'
import { GitCompareArrows } from 'lucide-react'
import { api } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

/**
 * Login screen (Checkpoint 2). Shown when there is no NextAuth session.
 *
 * In development with `ENABLE_DEV_LOGIN=true`, also offers a one-click
 * "Create demo org + login" shortcut that hits /api/auth/register.
 */
export function LoginScreen() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      // Use NextAuth's credentials provider via the dev-login shortcut
      // (which handles the CSRF dance). In production, the frontend
      // would call signIn() from next-auth/react.
      await api('/api/auth/dev-login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      })
      window.location.reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed')
    } finally {
      setBusy(false)
    }
  }

  async function quickDemo() {
    setError(null)
    setBusy(true)
    try {
      const demoEmail = `demo+${Date.now()}@feematch.in`
      await api('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          email: demoEmail,
          password: 'password123',
          name: 'Demo Owner',
          organizationName: 'My Institute (Demo)',
        }),
      })
      await api('/api/auth/dev-login', {
        method: 'POST',
        body: JSON.stringify({ email: demoEmail, password: 'password123' }),
      })
      window.location.reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Quick demo failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-muted/30 p-6">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground mb-4">
        <GitCompareArrows className="h-6 w-6" />
      </div>
      <h1 className="text-lg font-semibold">FeeMatch Ops</h1>
      <p className="text-sm text-muted-foreground mt-1 mb-6">Sign in to continue</p>

      <form onSubmit={submit} className="w-full max-w-sm space-y-3">
        <div className="space-y-1">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={busy}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={busy}
          />
        </div>
        {error && (
          <p className="text-sm text-red-600" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>

      {process.env.NODE_ENV === 'development' && (
        <div className="mt-6 w-full max-w-sm space-y-2">
          <p className="text-center text-[11px] text-muted-foreground">— or —</p>
          <Button variant="outline" className="w-full" onClick={quickDemo} disabled={busy}>
            Create a demo org & sign in
          </Button>
          <p className="text-center text-[10px] text-muted-foreground">
            Available in development only.
          </p>
        </div>
      )}
    </div>
  )
}
