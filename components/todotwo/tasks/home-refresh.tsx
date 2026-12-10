'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/todotwo/ui/button'

export function HomeRefresh() {
  const router = useRouter()
  const [pending, startRefresh] = React.useTransition()
  const refresh = React.useCallback(() => {
    if (!navigator.onLine || document.visibilityState !== 'visible' || pending) return
    // Leave forms, confirmation dialogs and in-flight task saves alone.
    if (document.querySelector('[role="dialog"], [aria-modal="true"], [aria-busy="true"]') ||
        document.activeElement?.matches('input, textarea, select, [contenteditable="true"]')) return
    startRefresh(() => router.refresh())
  }, [router, pending])

  React.useEffect(() => {
    const timer = window.setInterval(refresh, 120_000)
    window.addEventListener('online', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('online', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [refresh])

  return (
    <Button size="sm" variant="secondary" disabled={pending}
      onClick={() => startRefresh(() => router.refresh())}
      title="Updates automatically every 2 minutes while this page is active">
      <RefreshCw className={pending ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} aria-hidden="true" />
      {pending ? 'Refreshing...' : 'Refresh'}
    </Button>
  )
}
