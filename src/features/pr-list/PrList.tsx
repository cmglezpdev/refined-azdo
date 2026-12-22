import { useAnchors, useDomValue } from '@/app/dom'
import type { Settings } from '@/app/settings'
import { ACTIVE_LIMIT } from '@/azdo/client'
import { useActivePullRequests, useMe, useStack } from '@/azdo/queries'
import type { RepoRef } from '@/domain/model'
import type { StatusKey } from '@/domain/prStatus'
import { OpenThreads } from './OpenThreads'
import { PrStatus } from './PrStatus'
import { StackPills } from './StackPills'
import './pr-list.css'

const COMMENT_COUNT = '.repos-pr-list [role="row"] .repos-pr-list-comment-count'
const TITLE = '.repos-pr-list [role="row"] .bolt-table-two-line-cell .body-l'

export function PrList({ repoRef, settings }: { repoRef: RepoRef; settings: Settings }) {
  return (
    <>
      {settings.commentAuthors && <Comments repoRef={repoRef} bots={settings.reviewBots} preview={settings.commentPreview} />}
      {settings.stackPills && <Stacks repoRef={repoRef} />}
      {settings.prStatus && <Statuses repoRef={repoRef} hidden={settings.hiddenStatuses} />}
    </>
  )
}

function Comments({ repoRef, bots, preview }: { repoRef: RepoRef; bots: string[]; preview: boolean }) {
  const counts = useAnchors(COMMENT_COUNT)
  const me = useMe(repoRef.orgUrl)
  // Azure DevOps drops other columns in a narrow window, so this one's position changes.
  const column = useDomValue(() => {
    const cell = document.querySelector(COMMENT_COUNT)?.closest('[role="gridcell"]')
    return cell ? [...cell.parentElement!.children].indexOf(cell) + 1 : null
  })
  // Until the user is known, their own notes would look like review comments.
  if (me.isPending) return null
  return (
    <>
      {column && <style>{`.repos-pr-list > colgroup > col:nth-child(${column}) { width: 12.5rem !important; }`}</style>}
      {counts.map((count, index) => (
        <OpenThreads key={index} count={count} repoRef={repoRef} meId={me.data?.id ?? null} bots={bots} preview={preview} />
      ))}
    </>
  )
}

function Stacks({ repoRef }: { repoRef: RepoRef }) {
  const titles = useAnchors(TITLE)
  const repoStack = useStack(repoRef)
  if (!repoStack) return null
  return titles.map((title, index) => <StackPills key={index} title={title} repoRef={repoRef} repoStack={repoStack} />)
}

function Statuses({ repoRef, hidden }: { repoRef: RepoRef; hidden: readonly StatusKey[] }) {
  const titles = useAnchors(TITLE)
  const { data: active } = useActivePullRequests(repoRef)
  if (!active) return null
  const prs = new Map(active.map((pr) => [pr.id, pr]))
  return titles.map((title, index) => <PrStatus key={index} title={title} repoRef={repoRef} prs={prs} complete={active.length < ACTIVE_LIMIT} hidden={hidden} />)
}
