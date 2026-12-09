'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'

/** Re-renders the page from the server every few seconds while work is in progress. */
export function AutoRefresh({ active, intervalMs = 2500, maxMs = 5 * 60_000 }: { active: boolean; intervalMs?: number; maxMs?: number }) {
  const router = useRouter()
  const [startedAt] = useState(() => Date.now())
  const [timedOut, setTimedOut] = useState(false)

  useEffect(() => {
    if (!active || timedOut) return
    const id = setInterval(() => {
      if (Date.now() - startedAt > maxMs) {
        setTimedOut(true)
        return
      }
      if (document.visibilityState === 'visible') router.refresh()
    }, intervalMs)
    return () => clearInterval(id)
  }, [active, timedOut, intervalMs, maxMs, router, startedAt])

  if (!active) return null
  return (
    <p role="status" className="text-sm text-muted">
      {timedOut ? 'Still working. Reload the page to check again.' : 'Working… this page updates by itself.'}
    </p>
  )
}
