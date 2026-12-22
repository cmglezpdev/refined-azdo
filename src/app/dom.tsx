import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ATTR } from '@/bridge/protocol'

const listeners = new Set<() => void>()
let scheduled = false

export function onDomChange(listener: () => void): () => void {
  if (listeners.size === 0) observer.observe(document.documentElement, OBSERVED)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) observer.disconnect()
  }
}

const OBSERVED: MutationObserverInit = {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ['href', 'aria-expanded', 'datetime', ATTR.path, ATTR.files, ATTR.commit, ATTR.originalPath, ATTR.originalCommit, ATTR.thread, ATTR.isResolved, ATTR.push],
}

const observer = new MutationObserver(() => {
  if (scheduled) return
  scheduled = true
  requestAnimationFrame(() => {
    scheduled = false
    for (const listener of [...listeners]) listener()
  })
})

const sameElements = (a: Element[], b: Element[]) => a.length === b.length && a.every((element, index) => element === b[index])

/** The elements that match `selector` now. Follows the page as Azure DevOps re-renders it. */
export function useAnchors<E extends HTMLElement = HTMLElement>(selector: string): E[] {
  const [anchors, setAnchors] = useState<E[]>([])
  useEffect(() => {
    const read = () =>
      setAnchors((previous) => {
        const next = [...document.querySelectorAll<E>(selector)]
        return sameElements(previous, next) ? previous : next
      })
    read()
    return onDomChange(read)
  }, [selector])
  return anchors
}

/** Reads a value from the page and re-renders when it changes. `read` must return a primitive. */
export function useDomValue<T extends string | number | boolean | null>(read: () => T): T {
  const [value, setValue] = useState(read)
  useEffect(() => {
    const update = () => setValue(read())
    update()
    return onDomChange(update)
  })
  return value
}

const PLACES = {
  before: (anchor: Element, host: Element) => anchor.previousElementSibling === host || void anchor.before(host),
  after: (anchor: Element, host: Element) => anchor.nextElementSibling === host || void anchor.after(host),
  prepend: (anchor: Element, host: Element) => anchor.firstElementChild === host || void anchor.prepend(host),
  append: (anchor: Element, host: Element) => host.parentElement === anchor || void anchor.append(host),
}

const ISOLATED_EVENTS = ['click', 'dblclick', 'auxclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'keydown', 'keyup', 'keypress']

interface SlotProps {
  anchor: Element
  place: keyof typeof PLACES
  className?: string
  children: ReactNode
}

/**
 * Renders into the Azure DevOps page next to `anchor`, and goes back in if the page removes it.
 * Events stop at the slot, so a click here never triggers the row or link around it.
 */
export function Slot({ anchor, place, className = '', children }: SlotProps) {
  const [host] = useState(() => document.createElement('span'))
  useLayoutEffect(() => {
    host.className = `azx ${className}`
  }, [host, className])
  useLayoutEffect(() => {
    const put = () => void PLACES[place](anchor, host)
    put()
    const stop = onDomChange(put)
    return () => {
      stop()
      host.remove()
    }
  }, [anchor, place, host])
  useEffect(() => {
    const isolate = (event: Event) => {
      event.stopPropagation()
      const link = (event.target as Element).closest('a')
      if (event.type === 'click' && !(link && host.contains(link))) event.preventDefault()
    }
    for (const type of ISOLATED_EVENTS) host.addEventListener(type, isolate)
    return () => ISOLATED_EVENTS.forEach((type) => host.removeEventListener(type, isolate))
  }, [host])
  return createPortal(children, host)
}
