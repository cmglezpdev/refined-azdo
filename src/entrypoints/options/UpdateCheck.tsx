import { useCallback, useEffect, useReducer, useState } from 'react'
import { CHECKED_KEY, checkForUpdate, READY_KEY, updatedByStore, type CheckResult } from '@/app/updates'
import { MINUTE } from '@/constants'
import { relativeAge } from '@/features/blame/age'
import { useLocal } from './useLocal'

type Check = { kind: 'idle' } | { kind: 'checking' } | CheckResult

const FROM_STORE = updatedByStore()

function message(check: Check): string | null {
  switch (check.kind) {
    case 'idle':
      return null
    case 'checking':
      return 'Checking for updates…'
    case 'upToDate':
      return 'You have the latest version'
    case 'available':
      // A copy from GitHub shows the banner below.
      return FROM_STORE ? `Version ${check.version} is out. The browser is downloading it` : null
    case 'throttled':
      return 'The browser allows only a few checks in a row. Try again in a few minutes'
    case 'failed':
      return FROM_STORE ? 'The store did not answer' : 'Could not reach GitHub'
  }
}

/** Checks once when the page opens, and again on a click. */
export function UpdateCheck() {
  const [check, setCheck] = useState<Check>({ kind: 'checking' })
  const checkedAt = useLocal<number>(CHECKED_KEY)
  // Once the browser has downloaded it, the banner below says so.
  const ready = useLocal<string>(READY_KEY)
  useEveryMinute()

  const run = useCallback(async (asked: boolean) => {
    setCheck({ kind: 'checking' })
    const result = await checkForUpdate()
    // Only a click needs to hear that the browser refused.
    setCheck(!asked && result.kind === 'throttled' ? { kind: 'idle' } : result)
  }, [])
  useEffect(() => void run(false), [run])

  const checking = check.kind === 'checking'
  const shown = check.kind === 'available' && check.version === ready ? null : message(check)
  const text = [shown, !checking && checkedAt && `Last checked ${relativeAge(new Date(checkedAt).toISOString())}`].filter(Boolean).join('. ')
  return (
    <p className="hint update-check" aria-live="polite">
      {text && <span>{text}</span>}
      <button type="button" className="link" disabled={checking} onClick={() => void run(true)}>
        Check for updates
      </button>
    </p>
  )
}

/** Keeps "3 minutes ago" true while the page stays open. */
function useEveryMinute() {
  const [, tick] = useReducer((count: number) => count + 1, 0)
  useEffect(() => {
    const timer = setInterval(tick, MINUTE)
    return () => clearInterval(timer)
  }, [])
}
