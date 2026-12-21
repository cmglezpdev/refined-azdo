import { DAY } from '@/constants'

/** Days since the last update: more than the first number, at most the second. */
export const UPDATED_RANGES = {
  'last-day': { label: 'Last 24 hours', days: [-Infinity, 1] },
  'last-3-days': { label: 'Last 3 days', days: [-Infinity, 3] },
  'last-7-days': { label: 'Last 7 days', days: [-Infinity, 7] },
  'last-30-days': { label: 'Last 30 days', days: [-Infinity, 30] },
  'over-7-days': { label: 'More than 7 days ago', days: [7, Infinity] },
  'over-30-days': { label: 'More than 30 days ago', days: [30, Infinity] },
} as const satisfies Record<string, { label: string; days: readonly [number, number] }>

export type UpdatedRange = keyof typeof UPDATED_RANGES

/** A PR passes when it fits every part that is set. With several tags, one of them is enough. */
export interface PrFilter {
  tags: string[]
  conflicts: boolean | null
  /** Open comments that someone else wrote. */
  openComments: boolean | null
  updated: UpdatedRange | null
}

export const NO_FILTER: PrFilter = { tags: [], conflicts: null, openComments: null, updated: null }

/** What is known about a PR now. A fact is undefined while it loads, and when its call failed. */
export interface PrFacts {
  tags: string[] | undefined
  conflicts: boolean | undefined
  openComments: boolean | undefined
  updated: string | undefined
}

export const isSet = (filter: PrFilter) =>
  filter.tags.length > 0 || filter.conflicts !== null || filter.openComments !== null || filter.updated !== null

function isWithin(range: UpdatedRange, date: string, now: number): boolean {
  const [over, upTo] = UPDATED_RANGES[range].days
  const days = (now - Date.parse(date)) / DAY
  return days > over && days <= upTo
}

/** Undefined when the answer hangs on a fact that is not known. */
function evaluate(filter: PrFilter, facts: PrFacts, now: number): boolean | undefined {
  const answers = [
    filter.tags.length === 0 || facts.tags?.some((tag) => filter.tags.includes(tag)),
    filter.conflicts === null || (facts.conflicts === undefined ? undefined : facts.conflicts === filter.conflicts),
    filter.openComments === null || (facts.openComments === undefined ? undefined : facts.openComments === filter.openComments),
    filter.updated === null || (facts.updated === undefined ? undefined : isWithin(filter.updated, facts.updated, now)),
  ]
  if (answers.includes(false)) return false
  return answers.includes(undefined) ? undefined : true
}

/** An unknown fact passes, so a slow or failed call never hides a PR. */
export const matches = (filter: PrFilter, facts: PrFacts, now: number) => evaluate(filter, facts, now) !== false

/** A tab inside a section of the list. `holds` is undefined while the facts that it needs are unknown. */
export interface Tab<T> {
  id: string
  label: string
  /** Says on hover which PRs the tab holds. */
  hint?: string
  holds: (facts: T) => boolean | undefined
}

/** The tabs of the user's own section. */
export const ownTabs = (now: number): Tab<PrFacts>[] =>
  [
    { id: 'all', label: 'All', filter: NO_FILTER },
    { id: 'open-comments', label: 'Open comments', filter: { ...NO_FILTER, openComments: true } },
    { id: 'conflicts', label: 'Conflicts', filter: { ...NO_FILTER, conflicts: true } },
  ].map(({ filter, ...tab }) => ({ ...tab, holds: (facts: PrFacts) => evaluate(filter, facts, now) }))

/** The tabs that have PRs, and how many. Counts only what is known, so a count never drops as facts arrive. */
export const countTabs = <T>(tabs: readonly Tab<T>[], prs: T[]) =>
  tabs.map((tab) => ({ ...tab, count: prs.filter((facts) => tab.holds(facts) === true).length })).filter(({ count }) => count > 0)
