'use client'

import * as React from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { MonitorSmartphone } from 'lucide-react'

import { TODOTWO_BASE } from '@/lib/todotwo/routes'

/** Set on the kitchen tablet only: this device opens on the house screen. */
export const HOUSE_MODE_KEY = 'tt-house-mode'
/** Set for one browser session when someone taps "Open the full app". */
export const HOUSE_BYPASS_KEY = 'tt-house-bypass'

const HOUSE_PATH = `${TODOTWO_BASE}/house`
const IDLE_RETURN_MS = 5 * 60 * 1000

function isHouseDevice() {
  try {
    return localStorage.getItem(HOUSE_MODE_KEY) === '1'
  } catch {
    return false
  }
}

/**
 * Mounted in the authenticated app layout. On a device marked as the house
 * screen it sends the front page to the house screen, and returns there after
 * five idle minutes anywhere in the app. Every other device is untouched.
 */
export function HouseModeGuard() {
  const router = useRouter()
  const pathname = usePathname()

  React.useEffect(() => {
    if (!isHouseDevice()) return
    if (pathname === TODOTWO_BASE && sessionStorage.getItem(HOUSE_BYPASS_KEY) !== '1') {
      router.replace(HOUSE_PATH)
      return
    }

    let timer: ReturnType<typeof setTimeout>
    const reset = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        sessionStorage.removeItem(HOUSE_BYPASS_KEY)
        router.replace(HOUSE_PATH)
      }, IDLE_RETURN_MS)
    }
    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }))
    reset()
    return () => {
      clearTimeout(timer)
      events.forEach((e) => window.removeEventListener(e, reset))
    }
  }, [pathname, router])

  return null
}

/** Settings card: turn this device into (or back from) the house screen. */
export function HouseModeToggle() {
  const router = useRouter()
  const [on, setOn] = React.useState<boolean | null>(null)
  React.useEffect(() => setOn(isHouseDevice()), [])

  function toggle() {
    const next = !on
    if (next) {
      localStorage.setItem(HOUSE_MODE_KEY, '1')
      sessionStorage.removeItem(HOUSE_BYPASS_KEY)
      router.push(HOUSE_PATH)
    } else {
      localStorage.removeItem(HOUSE_MODE_KEY)
    }
    setOn(next)
  }

  return (
    <div className="flex items-start gap-3 rounded-lg border border-[var(--tt-rule)] bg-[var(--tt-surface)] p-4">
      <MonitorSmartphone className="mt-0.5 h-5 w-5 shrink-0 text-[var(--tt-accent)]" aria-hidden="true" />
      <span className="flex flex-1 flex-col gap-0.5">
        <span className="text-sm font-medium">House screen on this device</span>
        <span className="text-sm text-[var(--tt-ink-2)]">
          For the kitchen tablet. This device opens on the shared farm board and goes back to it after 5
          idle minutes. Your phone is not affected.{' '}
          <a href={HOUSE_PATH} className="text-[var(--tt-accent)] underline">
            Preview it
          </a>
        </span>
      </span>
      {on !== null && (
        <button
          type="button"
          role="switch"
          aria-checked={on}
          onClick={toggle}
          className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? 'bg-[var(--tt-accent)]' : 'bg-[var(--tt-surface-3)]'}`}
        >
          <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? 'left-6' : 'left-1'}`} />
          <span className="sr-only">House screen on this device</span>
        </button>
      )}
    </div>
  )
}
