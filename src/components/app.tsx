'use client'
import { useState, useEffect } from 'react'
import { AppShell } from '@/components/shared/app-shell'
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

export function App({ initialSession }: { initialSession: SessionInfo }) {
  const [view, setView] = useState<ViewKey>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search)
      const v = params.get('view') as ViewKey | null
      if (v) return v
    }
    return 'overview'
  })

  useEffect(() => {
    const url = new URL(window.location.href)
    if (view === 'overview') url.searchParams.delete('view')
    else url.searchParams.set('view', view)
    window.history.replaceState({}, '', url.toString())
  }, [view])

  return (
    <AppShell initialSession={initialSession} currentView={view} onNavigate={setView}>
      {view === 'overview' && <OverviewView onNavigate={setView} />}
      {view === 'reconciliation' && <ReconciliationView />}
      {view === 'payments' && <PaymentsView />}
      {view === 'students' && <StudentsView />}
      {view === 'fee-ledger' && <FeeLedgerView />}
      {view === 'imports' && <ImportsView />}
      {view === 'messages' && <MessagesView />}
      {view === 'reports' && <ReportsView />}
      {view === 'audit' && <AuditView />}
      {view === 'settings' && <SettingsView />}
    </AppShell>
  )
}
