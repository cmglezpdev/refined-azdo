import type { Reviewer, Thread } from './model'
import type { Tab } from './prFilter'
import { isOpen, isReviewBotSummary } from './threads'

export type ReviewTabId = 'active' | 'waiting' | 'reviewed'

/** The tabs of "Assigned to me", in the order that Azure DevOps gives its own. */
export const REVIEW_TABS: readonly Tab<{ reviewTab: ReviewTabId | undefined }>[] = (
  [
    ['active', 'Active', 'You have not voted yet, or you voted Waiting for author and every comment is resolved.'],
    [
      'waiting',
      'Waiting for author',
      'You voted Waiting for author and a comment is still open. When every comment is resolved, the pull request moves to Active.',
    ],
    ['reviewed', 'Reviewed', 'You approved it, approved it with suggestions, or rejected it.'],
  ] as const
).map(([id, label, hint]) => ({ id, label, hint, holds: ({ reviewTab }) => (reviewTab === undefined ? undefined : reviewTab === id) }))

/** What is known about a PR now. Undefined while it loads, and when its call failed. */
export interface ReviewFacts {
  reviewers: readonly Reviewer[] | undefined
  threads: readonly Thread[] | undefined
}

/**
 * The tab that a PR assigned to me goes on, or undefined while a fact that it needs is unknown.
 * Only a wait for the author needs the comments. My own count too, since a reviewer leaves most of them.
 */
export function reviewTab({ reviewers, threads }: ReviewFacts, meId: string | null, bots: string[]): ReviewTabId | undefined {
  if (!reviewers || meId === null) return undefined
  const me = reviewers.find(({ id }) => id.toLowerCase() === meId.toLowerCase())
  switch (me?.vote ?? 'none') {
    case 'approved':
    case 'rejected':
      return 'reviewed'
    case 'none':
      return 'active'
    case 'waiting':
      if (!threads) return undefined
      return threads.some((thread) => isOpen(thread) && !isReviewBotSummary(thread, bots)) ? 'waiting' : 'active'
  }
}
