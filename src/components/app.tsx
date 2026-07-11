'use client'
import { useState, useEffect } from 'react'
import { AppShell } from '@/components/shared/app-shell'
import { OnboardingWizard } from '@/components/shared/onboarding-wizard'
import { type SessionInfo, type ViewKey } from '@/lib/api'
import { OverviewView } from '@/components/views/overview'
import { ReconciliationView } from '@/components/views/reconciliation'
import { PaymentsView } from '@/components/views/payments'
import { StudentsView } from '@/components/views/students'
import { FeeLedgerView } from '@/components/views/fee-ledger'
import { ImportsView } from '@/components/views/imports'
import { MessagesView } from '@/components/views/messages'
import { ReportsView } from '@/components/views/reports'
import { AuditView } from '@/components/views/audit'
import { SettingsView } from '@/components/views/settings'
import { AnalyticsView } from '@/components/views/analytics'

export function App({ initialSession }: { initialSession: SessionInfo }) {
  const [view, setView] = useState<ViewKey>('overview')
  const [onboardingOpen, setOnboardingOpen] = useState(false)

  // Read view from URL on client mount (avoids SSR hydration mismatch)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const v = params.get('view') as ViewKey | null
    if (v) setView(v)
  }, [])

  useEffect(() => {
    const url = new URL(window.location.href)
    if (view === 'overview') url.searchParams.delete('view')
    else url.searchParams.set('view', view)
    window.history.replaceState({}, '', url.toString())
  }, [view])

  // Check if onboarding should auto-show (first visit, not demo)
  useEffect(() => {
    if (typeof window === 'undefined') return
    const dismissed = localStorage.getItem('fm_onboarding_dismissed')
    if (!dismissed && !initialSession.isDemo) {
      setOnboardingOpen(true)
    }
  }, [initialSession.isDemo])

  const closeOnboarding = () => {
    setOnboardingOpen(false)
    if (typeof window !== 'undefined') {
      localStorage.setItem('fm_onboarding_dismissed', '1')
    }
  }

  return (
    <>
      <AppShell
        initialSession={initialSession}
        currentView={view}
        onNavigate={setView}
        onOpenOnboarding={() => setOnboardingOpen(true)}
      >
        <div key={view} className="animate-in fade-in slide-in-from-bottom-2 duration-300">
          {view === 'overview' && <OverviewView onNavigate={setView} onOpenOnboarding={() => setOnboardingOpen(true)} />}
          {view === 'reconciliation' && <ReconciliationView />}
          {view === 'payments' && <PaymentsView />}
          {view === 'students' && <StudentsView />}
          {view === 'fee-ledger' && <FeeLedgerView />}
          {view === 'imports' && <ImportsView />}
          {view === 'messages' && <MessagesView />}
          {view === 'reports' && <ReportsView />}
          {view === 'analytics' && <AnalyticsView />}
          {view === 'audit' && <AuditView />}
          {view === 'settings' && <SettingsView onOpenOnboarding={() => setOnboardingOpen(true)} />}
        </div>
      </AppShell>
      {onboardingOpen && (
        <OnboardingWizard
          onClose={closeOnboarding}
          onNavigate={setView}
          session={initialSession}
        />
      )}
    </>
  )
}
