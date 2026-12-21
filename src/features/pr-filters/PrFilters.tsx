import { useEffect, useEffectEvent, useRef } from 'react'
import { useAnchors } from '@/app/dom'
import { repoUrl } from '@/app/route'
import type { Settings } from '@/app/settings'
import { useKnownPullRequests, useMe, useThreadsOf } from '@/azdo/queries'
import type { RepoRef } from '@/domain/model'
import { countTabs, isSet, matches, NO_FILTER, ownTabs, type PrFacts, type PrFilter } from '@/domain/prFilter'
import { REVIEW_TABS, reviewTab, type ReviewTabId } from '@/domain/reviewTabs'
import { threadsToResolve } from '@/domain/prompts'
import { FilterBar } from './FilterBar'
import { SectionTabs } from './SectionTabs'
import { useAllRows, useEveryVote, useHiddenRows, useSections, type Row, type Section } from './sections'
import { useSessionState } from './useSessionState'
import './pr-filters.css'

const BAR_END = '.repos-pr-listing-filterbar .vss-FilterBar--right-items'
const CLEAR = '.repos-pr-listing-filterbar .vss-FilterBar--action-clear'

const byName = new Intl.Collator(undefined, { numeric: true }).compare

type RowFacts = PrFacts & { reviewTab: ReviewTabId | undefined }

/**
 * Filters for the PR list, tabs inside the section that holds only the user's own PRs, and tabs that sort
 * "Assigned to me" by open comments in place of the native ones.
 */
export function PrFilters({ repoRef, settings }: { repoRef: RepoRef; settings: Settings }) {
  const sections = useSections()
  const [nativeBarEnd] = useAnchors(BAR_END)
  const barEnd = settings.prFilters ? nativeBarEnd : undefined
  const [saved, setFilter] = useSessionState(`azx-pr-filter:${repoUrl(repoRef)}`, NO_FILTER)
  const [chosenViews, setChosenViews] = useSessionState<Record<string, string>>(`azx-pr-views:${repoUrl(repoRef)}`, {})
  const filter = barEnd ? saved : NO_FILTER
  const filtering = isSet(filter)
  useOpenBar(barEnd !== undefined, settings.prFilters && isSet(saved))
  useClearButton(() => settings.prFilters && setFilter(NO_FILTER))
  useAllRows({ onMine: barEnd !== undefined || settings.sectionTabs || settings.reviewTabs, onActive: filtering })
  useEveryVote(settings.reviewTabs)

  const rows = sections.flatMap((section) => section.rows)
  const wantsTabs = ({ title, hasNativeTabs }: Section) => title !== null && (hasNativeTabs ? settings.reviewTabs : settings.sectionTabs)
  const askedSections = sections.filter((section) => filtering || wantsTabs(section))
  const asked = new Set(askedSections.flatMap((section) => section.rows.map(({ prId }) => prId)))
  const me = useMe(repoRef.orgUrl)
  const prs = useKnownPullRequests(repoRef, [...asked])
  const threads = useThreadsOf(repoRef, [...asked])
  const meId = me.data?.id ?? null
  const factsOf = ({ prId, updated }: Row): RowFacts => {
    const open = threads.get(prId)
    const pr = prs.get(prId)
    return {
      tags: pr?.tags,
      conflicts: pr?.hasConflicts,
      openComments: open && !me.isPending ? threadsToResolve(open, meId, settings.reviewBots).length > 0 : undefined,
      updated,
      reviewTab: reviewTab({ reviewers: pr?.reviewers, threads: open }, meId, settings.reviewBots),
    }
  }

  const now = Date.now()
  const facts = new Map(rows.map((row) => [row, factsOf(row)]))
  const fits = (row: Row, wanted: PrFilter) => matches(wanted, facts.get(row)!, now)
  const tabbed = sections.flatMap((section) => {
    const { title, hasNativeTabs, hasMore, rows: own } = section
    if (!title || !wantsTabs(section)) return []
    const isMine = meId !== null && own.length > 0 && own.every(({ prId }) => prs.get(prId)?.author.id === meId)
    if (!hasNativeTabs && !isMine) return []
    const tabs = countTabs<RowFacts>(hasNativeTabs ? REVIEW_TABS : ownTabs(now), own.filter((row) => fits(row, filter)).map((row) => facts.get(row)!))
    // Ours replace the native tabs, so they stay with a single tab, whose hint says what it holds.
    if (!hasNativeTabs && tabs.length < 2) return []
    const name = title.firstElementChild?.textContent ?? ''
    return [{ title, name, hasMore, rows: own, tabs, selected: tabs.find(({ id }) => id === chosenViews[name]) ?? tabs[0] }]
  })
  const onOtherTab = new Set(tabbed.flatMap(({ rows: own, selected }) => own.filter((row) => selected?.holds(facts.get(row)!) === false)))
  useHiddenRows(sections, (row) => !fits(row, filter) || onOtherTab.has(row))

  // Active draws its rows as the user scrolls, so there the tags come from every open PR.
  const tagged = sections.some(({ title }) => title) ? rows.flatMap(({ prId }) => prs.get(prId) ?? []) : [...prs.values()]
  const tags = new Set([...tagged.flatMap((pr) => pr.tags), ...filter.tags])

  return (
    <>
      {barEnd && (
        <FilterBar
          end={barEnd}
          tags={[...tags].sort(byName)}
          filter={filter}
          onChange={setFilter}
          status={filtering ? `${rows.filter((row) => fits(row, filter)).length} of ${rows.length}` : ''}
        />
      )}
      {tabbed.map(({ title, name, hasMore, tabs, selected }, index) => (
        <SectionTabs
          key={index}
          title={title}
          hasMore={hasMore}
          tabs={tabs}
          selected={selected?.id}
          onSelect={(id) => setChosenViews({ ...chosenViews, [name]: id })}
        />
      ))}
    </>
  )
}

/** Mine opens with its filter bar closed. A saved filter opens it, as Azure DevOps does for its own filters. */
function useOpenBar(isOpen: boolean, hasSaved: boolean) {
  const [toggle] = useAnchors('#__bolt-filter')
  const settled = useRef(false)
  useEffect(() => {
    if (settled.current || !toggle) return
    settled.current = true
    if (hasSaved && !isOpen) toggle.click()
  }, [toggle, hasSaved, isOpen])
}

function useClearButton(onClear: () => void) {
  const clear = useEffectEvent(onClear)
  useEffect(() => {
    const onClick = (event: Event) => {
      if ((event.target as Element).closest(CLEAR)) clear()
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [])
}
