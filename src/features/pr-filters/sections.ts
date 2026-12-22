import { useEffect, useLayoutEffect, useState } from 'react'
import { onDomChange } from '@/app/dom'
import { skipHiddenRows } from '@/app/hiddenRows'
import { PR_LIST, send } from '@/bridge/protocol'
import { MARK } from '@/constants'
import { rowPrId } from '@/features/pr-list/row'

const ROW = `${PR_LIST} [role=row]`
const SECTION = '.repos-pr-section-card'
const NATIVE_TABS = '.repos-pr-section-tabs'
/** Only Mine names its sections. Their last row is a link to more PRs, so drawing every row loads nothing. */
const MINE_LIST = `${SECTION}:has(.repos-pr-section-header-title) ${PR_LIST}`
const ACTIVE_LIST = `${SECTION}:not(:has(.repos-pr-section-header-title)) ${PR_LIST}`

export interface Row {
  element: Element
  prId: number
  /** The date that the row itself shows. */
  updated: string | undefined
}

export interface Section {
  /** Null on Active, where the one section has no header. */
  title: Element | null
  hasNativeTabs: boolean
  /** The last row loads more PRs. */
  hasMore: boolean
  rows: Row[]
}

const readSections = (): Section[] =>
  [...document.querySelectorAll(SECTION)].map((section) => {
    const elements = [...section.querySelectorAll(ROW)]
    const rows = elements.flatMap((element) => {
      const prId = rowPrId(element)
      return prId === null ? [] : [{ element, prId, updated: element.querySelector('time')?.dateTime }]
    })
    return {
      title: section.querySelector('.repos-pr-section-header-title'),
      hasNativeTabs: section.querySelector(NATIVE_TABS) !== null,
      hasMore: rows.length < elements.length,
      rows,
    }
  })

const flatten = (sections: Section[]) =>
  sections.flatMap(({ title, hasNativeTabs, hasMore, rows }) => [title, hasNativeTabs, hasMore, ...rows.flatMap((row) => [row.element, row.prId, row.updated])])

const isSame = (a: Section[], b: Section[]) => {
  const [before, after] = [flatten(a), flatten(b)]
  return before.length === after.length && before.every((value, index) => value === after[index])
}

/** The sections of the PR list and their rows now. */
export function useSections(): Section[] {
  const [sections, setSections] = useState<Section[]>([])
  useEffect(() => {
    const read = () =>
      setSections((previous) => {
        const next = readSections()
        return isSame(previous, next) ? previous : next
      })
    read()
    return onDomChange(read)
  }, [])
  return sections
}

/** The page draws only the rows near the window. A filter, its list of tags and a count need all of them. */
export function useAllRows({ onMine, onActive }: { onMine: boolean; onActive: boolean }) {
  useDrawnRows(MINE_LIST, onMine)
  useDrawnRows(ACTIVE_LIST, onActive)
}

/** On Active, drawing the last row loads 50 more PRs, so this goes on until there are no more. */
function useDrawnRows(selector: string, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    const drawn = new Set<Element>()
    const apply = () => {
      for (const list of document.querySelectorAll(selector)) {
        if (!drawn.has(list)) {
          drawn.add(list)
          send(list, 'azx:draw-all-rows', null)
        }
        const last = [...list.querySelectorAll(ROW)].at(-1)
        if (last && rowPrId(last) === null && selector === ACTIVE_LIST) send(list, 'azx:load-more-rows', null)
      }
    }
    apply()
    const stop = onDomChange(apply)
    return () => {
      stop()
      for (const list of drawn) send(list, 'azx:draw-rows-in-view', null)
    }
  }, [selector, enabled])
}

/** "Assigned to me" shows the PRs of one vote at a time. This shows them all, so that we can sort them into our own tabs. */
export function useEveryVote(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    const sent = new Set<Element>()
    const apply = () => {
      for (const section of document.querySelectorAll(`${SECTION}:has(${NATIVE_TABS})`)) {
        sent.add(section)
        send(section, 'azx:show-every-vote', null)
      }
    }
    apply()
    const stop = onDomChange(apply)
    return () => {
      stop()
      for (const section of sent) send(section, 'azx:show-vote-tab', null)
    }
  }, [enabled])
}

export function useHiddenRows(sections: Section[], isHidden: (row: Row) => boolean) {
  useLayoutEffect(() => {
    for (const { rows } of sections) for (const row of rows) row.element.toggleAttribute(MARK.hidden, isHidden(row))
  })
  useEffect(() => {
    const stopSkipping = skipHiddenRows(PR_LIST)
    return () => {
      stopSkipping()
      document.querySelectorAll(`${ROW}[${MARK.hidden}]`).forEach((row) => row.removeAttribute(MARK.hidden))
    }
  }, [])
}
