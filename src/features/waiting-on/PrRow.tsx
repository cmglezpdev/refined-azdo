import type { ReactNode } from 'react'
import { prUrl } from '@/app/route'
import type { PrState } from '@/azdo/queries'
import type { RepoRef } from '@/domain/model'

export type Group = 'open' | 'abandoned' | 'unknown' | 'loading' | 'merged'

const GROUP_OF = { active: 'open', abandoned: 'abandoned', completed: 'merged' } as const

export function groupOf(state: PrState): Group {
  switch (state.kind) {
    case 'known':
      return GROUP_OF[state.pr.status]
    case 'loading':
      return 'loading'
    case 'signed-out':
    case 'token-rejected':
    case 'failed':
      return 'unknown'
  }
}

const STATUS = { active: 'Active', abandoned: 'Abandoned', completed: 'Merged' }

function describe(state: PrState): string {
  switch (state.kind) {
    case 'loading':
      return 'Loading…'
    case 'known':
      return [STATUS[state.pr.status], state.pr.repoRef.repo, state.pr.author.name].join(' · ')
    case 'signed-out':
    case 'token-rejected':
      return 'Status unknown'
    case 'failed':
      return state.status === 403 || state.status === 404 ? 'Not found, or you have no access' : 'Could not be read'
  }
}

interface PrRowProps {
  repoRef: RepoRef
  prId: number
  state: PrState
  children: ReactNode
}

export function PrRow({ repoRef, prId, state, children }: PrRowProps) {
  const title = state.kind === 'known' ? state.pr.title : repoRef.repo
  const status = describe(state)
  return (
    <li className="azx-waiting-row flex-row">
      <GroupIcon group={groupOf(state)} />
      <div className="azx-waiting-text flex-grow">
        <a className="azx-waiting-link bolt-link no-underline-link body-m text-ellipsis" href={prUrl(repoRef, prId)} title={title}>
          !{prId} {title}
        </a>
        <div className="body-s secondary-text text-ellipsis" title={status}>
          {status}
        </div>
      </div>
      {children}
    </li>
  )
}

const ICONS: Record<Group, { color: string; sign: string | null }> = {
  open: { color: 'active', sign: 'M8 4v4.2l2.6 1.6' },
  abandoned: { color: 'neutral', sign: 'M4.8 11.2l6.4-6.4' },
  unknown: { color: 'neutral', sign: null },
  loading: { color: 'neutral', sign: null },
  merged: { color: 'success', sign: 'M4.6 8.3l2.3 2.3 4.5-4.8' },
}

function GroupIcon({ group }: { group: Group }) {
  const { color, sign } = ICONS[group]
  return (
    <svg className={`bolt-status flex-noshrink ${color}`} width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      {sign ? (
        <>
          <circle cx="8" cy="8" r="8" />
          <path d={sign} fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2.75 2.75" />
      )}
    </svg>
  )
}
