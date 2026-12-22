import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import type { PrRoute } from '@/app/App'
import { Slot } from '@/app/dom'
import type { Settings } from '@/app/settings'
import { useThreads } from '@/azdo/queries'
import { FEED_ROW, type Push } from '@/bridge/protocol'
import { MARK } from '@/constants'
import { excerpt } from '@/domain/excerpt'
import type { Thread } from '@/domain/model'
import { resolvedRuns } from '@/domain/resolvedRuns'
import { authorNames } from '@/domain/threads'
import { FileIcon } from '@/features/file-icons/FileIcon'
import { useAllRows, useFeed, useScrollToThread, type Row } from './feed'
import './folded-feed.css'

type Ids = ReadonlySet<number>

interface ResolvedRow extends Row {
  card: Element
  thread: Thread
}

/** Folds each resolved comment and each push of the overview to one line, and neighbouring comments to one bar. */
export function FoldedFeed({ route, settings }: { route: PrRoute; settings: Settings }) {
  const { repoRef, prId, threadId } = route
  const { data: threads = [], isSuccess } = useThreads(repoRef, prId)
  const feed = useFeed()
  useAllRows()
  const [expanded, setExpanded] = useState<Ids>(new Set())
  /** The threads of the open groups. By thread, so that a group stays open while threads join or leave it. */
  const [opened, setOpened] = useState<Ids>(new Set())
  const [expandedPushes, setExpandedPushes] = useState<Ids>(new Set())

  const threadOf = new Map(threads.map((thread) => [thread.id, thread]))
  const rows = feed.map((row) => {
    const thread = row.threadId === null ? undefined : threadOf.get(row.threadId)
    return { ...row, thread, resolved: row.resolved && thread !== undefined && row.card !== null }
  })
  const runs = resolvedRuns(rows) as ResolvedRow[][]
  const isOpen = (run: ResolvedRow[]) => run.length === 1 || run.some(({ thread }) => opened.has(thread.id))
  const hidden = new Set(runs.filter((run) => !isOpen(run)).flatMap((run) => run.slice(1).map(({ element }) => element)))
  const pushes = feed.flatMap(({ card, push, element }) => (card && push ? [{ card, element, push: JSON.parse(push) as Push }] : []))

  const groupOf = new Map(runs.filter((run) => run.length > 1 && isOpen(run)).flatMap((run) => run.map(({ element }) => [element, run])))
  const lines = new Set([
    ...runs.filter((run) => (run.length > 1 ? !isOpen(run) : !expanded.has(run[0]!.thread.id))).map((run) => run[0]!.element),
    ...pushes.filter(({ push }) => !expandedPushes.has(push.id)).map(({ element }) => element),
  ])
  const visible = feed.map(({ element }) => element).filter((element) => !hidden.has(element))
  /** Less space under a line before another line, and under a comment before the next one of its open group. */
  const spacing = (element: Element) => {
    const next = visible[visible.indexOf(element) + 1]
    if (!next) return ''
    const group = groupOf.get(element)
    const isTight = group ? groupOf.get(next) === group : lines.has(element) && lines.has(next)
    return isTight ? 'azx-fold-tight' : ''
  }

  useEffect(() => {
    if (threadId === null) return
    setExpanded((ids) => new Set(ids).add(threadId))
    setOpened((ids) => new Set(ids).add(threadId))
  }, [threadId])

  useEffect(() => {
    // A comment that is active again folds when it is resolved again.
    const active = feed.flatMap((row) => (row.threadId !== null && !row.resolved && expanded.has(row.threadId) ? [row.threadId] : []))
    if (active.length > 0) setExpanded(toggle(expanded, active, false))
    const joined = runs.filter((run) => run.length > 1 && isOpen(run)).flatMap(idsOf).filter((id) => !opened.has(id))
    if (joined.length > 0) setOpened(toggle(opened, joined, true))
  })

  useLayoutEffect(() => {
    for (const { element } of feed) element.toggleAttribute(MARK.hidden, hidden.has(element))
  })
  useScrollToThread(isSuccess ? threadId : null, feed)
  useEffect(() => () => document.querySelectorAll(`${FEED_ROW}[${MARK.hidden}]`).forEach((row) => row.removeAttribute(MARK.hidden)), [])

  const names = authorNames(threads)
  return [
    ...pushes.map(({ card, element, push }) => (
      <Slot key={`push-${push.id}`} anchor={card} place="prepend" className={`azx-fold ${spacing(element)}`}>
        <Toggle open={expandedPushes.has(push.id)} onToggle={(open) => setExpandedPushes(toggle(expandedPushes, [push.id], open))}>
          <PushSummary push={push} open={expandedPushes.has(push.id)} />
        </Toggle>
      </Slot>
    )),
    ...runs.flatMap((run) => [
      run.length > 1 && (
        <GroupBar key={`group-${run[0]!.thread.id}`} run={run} className={spacing(run[0]!.element)} open={isOpen(run)} onToggle={(open) => setOpened(toggle(opened, idsOf(run), open))} />
      ),
      ...run.map(({ card, element, thread }) => (
        <Slot key={thread.id} anchor={card} place="prepend" className={`azx-fold ${spacing(element)}`}>
          <Toggle open={expanded.has(thread.id)} onToggle={(open) => setExpanded(toggle(expanded, [thread.id], open))}>
            <Summary thread={thread} names={names} materialIcons={settings.materialIcons} open={expanded.has(thread.id)} />
          </Toggle>
        </Slot>
      )),
    ]),
  ]
}

const idsOf = (run: ResolvedRow[]) => run.map(({ thread }) => thread.id)

function toggle(ids: Ids, changed: number[], on: boolean): Ids {
  const next = new Set(ids)
  for (const id of changed) on ? next.add(id) : next.delete(id)
  return next
}

function Toggle({ open, onToggle, children }: { open: boolean; onToggle: (open: boolean) => void; children: ReactNode }) {
  return (
    <button type="button" className="azx-fold-toggle bolt-focus-treatment" aria-expanded={open} onClick={() => onToggle(!open)}>
      <span className="fluent-icons-enabled">
        <span aria-hidden="true" className={`flex-noshrink fabric-icon ms-Icon--${open ? 'ChevronDownMed' : 'ChevronRightMed'} small`} />
      </span>
      {children}
    </button>
  )
}

interface SummaryProps {
  thread: Thread
  names: ReadonlyMap<string, string>
  materialIcons: boolean
  open: boolean
}

function Summary({ thread: { file, comments }, names, materialIcons, open }: SummaryProps) {
  const [{ author, text }] = comments
  return (
    <span className={open ? 'screen-reader-only' : 'azx-fold-summary'}>
      {file && <FileIcon path={file.path} kind="file" material={materialIcons} />}
      <strong>{file ? fileName(file.path) : author.name}</strong>{' '}
      <span className="azx-fold-detail">{file ? `${file.path}${file.line === null ? '' : `:${file.line}`}` : excerpt(text, names)}</span>
    </span>
  )
}

function PushSummary({ push: { author, count, titles }, open }: { push: Push; open: boolean }) {
  return (
    <span className={open ? 'screen-reader-only' : 'azx-fold-summary'}>
      <strong>
        {author} pushed {count} {count === '1' ? 'commit' : 'commits'}
      </strong>{' '}
      <span className="azx-fold-detail">{titles.join(', ')}</span>
    </span>
  )
}

const fileName = (path: string) => path.split('/').pop()!

function GroupBar({ run, className, open, onToggle }: { run: ResolvedRow[]; className: string; open: boolean; onToggle: (open: boolean) => void }) {
  const files = new Set(run.flatMap(({ thread }) => (thread.file ? [fileName(thread.file.path)] : [])))
  return (
    <Slot anchor={run[0]!.card} place="before" className={`azx-fold-group ${className}`}>
      <Toggle open={open} onToggle={onToggle}>
        <span className="azx-fold-summary">
          <strong>{run.length} resolved comments</strong>{' '}
          <span className="azx-fold-detail">{[...files].join(', ')}</span>
        </span>
      </Toggle>
    </Slot>
  )
}
