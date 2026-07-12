'use client'
import { useEffect, useState, useRef } from 'react'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Bell, AlertTriangle, Activity, Info, CheckCircle2, Clock,
  MessageSquare, CreditCard,
} from 'lucide-react'
import type { ViewKey } from '@/lib/api'

interface FeedItem {
  id: string
  type: 'exception' | 'audit' | 'info'
  title: string
  description: string
  severity?: string
  timestamp: string
  action?: string
  entityId?: string | null
}

interface NotificationData {
  feed: FeedItem[]
  summary: {
    openExceptions: number
    unmatchedPayments: number
    queuedMessages: number
    total: number
  }
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  return `${days}d ago`
}

export function NotificationsBell({ onNavigate }: { onNavigate: (v: ViewKey) => void }) {
  const [data, setData] = useState<NotificationData | null>(null)
  const [open, setOpen] = useState(false)
  const lastTotal = useRef(0)
  const [hasNew, setHasNew] = useState(false)

  const load = () => {
    api<NotificationData>('/api/notifications')
      .then(d => {
        if (d.summary.total > lastTotal.current && lastTotal.current > 0) setHasNew(true)
        lastTotal.current = d.summary.total
        setData(d)
      })
      .catch(() => {})
  }
  useEffect(() => {
    load()
    const interval = setInterval(load, 30000) // poll every 30s
    return () => clearInterval(interval)
  }, [])

  const handleOpen = (o: boolean) => {
    setOpen(o)
    if (o) setHasNew(false)
  }

  const handleItemClick = (item: FeedItem) => {
    setOpen(false)
    if (item.action === 'view-reconciliation') onNavigate('reconciliation')
    else if (item.action === 'view-audit') onNavigate('audit')
  }

  const iconFor = (item: FeedItem) => {
    if (item.type === 'exception') return <AlertTriangle className={cn('h-3.5 w-3.5', item.severity === 'critical' ? 'text-red-600' : item.severity === 'high' ? 'text-orange-600' : 'text-amber-600')} />
    if (item.type === 'audit') return <Activity className="h-3.5 w-3.5 text-emerald-600" />
    return <Info className="h-3.5 w-3.5 text-blue-600" />
  }

  const count = data?.summary.total || 0

  return (
    <DropdownMenu open={open} onOpenChange={handleOpen}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative h-9 w-9" aria-label="Notifications">
          <Bell className="h-4 w-4" />
          {count > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
              {count > 9 ? '9+' : count}
            </span>
          )}
          {hasNew && (
            <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-red-500 animate-ping" />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between px-3 py-2.5 border-b">
          <span className="text-sm font-semibold">Notifications</span>
          {data && (
            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              {data.summary.openExceptions > 0 && (
                <Badge variant="outline" className="bg-red-50 text-red-700 border-red-200 text-[10px] px-1.5 gap-0.5">
                  <AlertTriangle className="h-2.5 w-2.5" /> {data.summary.openExceptions}
                </Badge>
              )}
              {data.summary.unmatchedPayments > 0 && (
                <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200 text-[10px] px-1.5 gap-0.5">
                  <CreditCard className="h-2.5 w-2.5" /> {data.summary.unmatchedPayments}
                </Badge>
              )}
              {data.summary.queuedMessages > 0 && (
                <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200 text-[10px] px-1.5 gap-0.5">
                  <MessageSquare className="h-2.5 w-2.5" /> {data.summary.queuedMessages}
                </Badge>
              )}
            </div>
          )}
        </div>
        <ScrollArea className="max-h-96">
          {data?.feed.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 px-4 text-center">
              <CheckCircle2 className="h-8 w-8 text-emerald-500 mb-2" />
              <p className="text-sm font-medium">All caught up</p>
              <p className="text-xs text-muted-foreground mt-0.5">No pending notifications.</p>
            </div>
          ) : (
            <div className="divide-y">
              {data?.feed.map(item => (
                <DropdownMenuItem
                  key={item.id}
                  onClick={() => handleItemClick(item)}
                  className="flex items-start gap-2.5 p-2.5 cursor-pointer focus:bg-muted/60"
                >
                  <div className="mt-0.5 shrink-0">{iconFor(item)}</div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium capitalize truncate">{item.title}</p>
                    <p className="text-[11px] text-muted-foreground truncate">{item.description}</p>
                    <p className="text-[10px] text-muted-foreground/70 mt-0.5 flex items-center gap-1">
                      <Clock className="h-2.5 w-2.5" /> {timeAgo(item.timestamp)}
                    </p>
                  </div>
                </DropdownMenuItem>
              ))}
            </div>
          )}
        </ScrollArea>
        <DropdownMenuSeparator className="my-0" />
        <div className="p-2">
          <Button
            variant="ghost"
            size="sm"
            className="w-full text-xs h-7"
            onClick={() => { setOpen(false); onNavigate('reconciliation') }}
          >
            Open Reconciliation
          </Button>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
