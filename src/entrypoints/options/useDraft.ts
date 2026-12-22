import { useCallback, useEffect, useRef, useState } from 'react'
import { saveSettings, type Settings } from '@/app/settings'
import { useSettings } from '@/app/useSettings'

/** chrome.storage.sync allows 120 writes a minute. */
const SAVE_DELAY = 600

export type SaveStatus = { kind: 'idle' | 'saving' | 'saved' } | { kind: 'failed'; message: string }

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/**
 * The stored settings with this page's edits on top. An edit stays on top until storage holds the same
 * value, so a slow save or a change from another page never replaces what the user is typing.
 */
export function useDraft() {
  const stored = useSettings()
  const [edits, setEdits] = useState<Partial<Settings>>({})
  const [status, setStatus] = useState<SaveStatus>({ kind: 'idle' })
  const unsaved = useRef<Partial<Settings>>({})
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const flush = useCallback(async () => {
    clearTimeout(timer.current)
    const change = unsaved.current
    if (Object.keys(change).length === 0) return
    unsaved.current = {}
    try {
      await saveSettings(change)
      if (Object.keys(unsaved.current).length === 0) setStatus({ kind: 'saved' })
    } catch (error) {
      // Kept for the next try, under anything typed since.
      unsaved.current = { ...change, ...unsaved.current }
      setStatus({ kind: 'failed', message: error instanceof Error ? error.message : String(error) })
    }
  }, [])

  const change = useCallback(
    (next: Partial<Settings>) => {
      unsaved.current = { ...unsaved.current, ...next }
      setEdits((current) => ({ ...current, ...next }))
      setStatus({ kind: 'saving' })
      clearTimeout(timer.current)
      timer.current = setTimeout(flush, SAVE_DELAY)
    },
    [flush],
  )

  useEffect(() => {
    if (!stored) return
    setEdits((current) => {
      const left = Object.entries(current).filter(([name, value]) => !same(value, stored[name as keyof Settings]))
      return left.length === Object.keys(current).length ? current : Object.fromEntries(left)
    })
  }, [stored])

  useEffect(() => {
    const leave = () => document.visibilityState === 'hidden' && void flush()
    document.addEventListener('visibilitychange', leave)
    return () => document.removeEventListener('visibilitychange', leave)
  }, [flush])

  return { settings: stored && { ...stored, ...edits }, status, change }
}
