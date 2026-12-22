import { MARK } from '@/constants'

const STEP = { ArrowDown: 'nextElementSibling', ArrowUp: 'previousElementSibling' } as const

/** Native lists move focus one row at a time and get stuck before a hidden one. Returns a function that stops this. */
export function skipHiddenRows(list: string): () => void {
  const rows = `${list} [role=row]`
  const onKeyDown = (event: KeyboardEvent) => {
    const direction = STEP[event.key as keyof typeof STEP]
    if (!direction) return
    const target = event.target as Element
    const row = target.closest(rows)
    // With the focus on the list itself, the arrow down goes to its first row.
    const fromList = target.matches(list) && event.key === 'ArrowDown' ? target.querySelector(rows) : null
    let next = row ? row[direction] : fromList
    if (!next?.hasAttribute(MARK.hidden)) return
    event.preventDefault()
    event.stopPropagation()
    while (next?.hasAttribute(MARK.hidden)) next = next[direction]
    if (next?.matches(rows)) (next as HTMLElement).focus()
  }
  document.addEventListener('keydown', onKeyDown, true)
  return () => document.removeEventListener('keydown', onKeyDown, true)
}
