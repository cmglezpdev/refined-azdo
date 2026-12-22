import { browser } from 'wxt/browser'
import { DAY } from '@/constants'
import type { PullRequest } from '@/domain/model'
import type { PrCommits } from '@/domain/stack'

/*
 * The stack needs the commits of every open PR, at two calls each. Between two fixed commits that list never
 * changes, so it is kept for the next page load: one entry per PR, replaced when either end moves.
 */
const PREFIX = 'pr-commits:'
const MAX_AGE_MS = 30 * DAY

interface Entry {
  source: string
  target: string
  commits: string[]
  firstParent: readonly string[]
  savedAt: number
}

export async function cachedPrCommits(pr: PullRequest, read: (pr: PullRequest) => Promise<PrCommits>): Promise<PrCommits> {
  const key = `${PREFIX}${pr.repoId}:${pr.id}`
  const kept = (await browser.storage.local.get(key))[key] as Entry | undefined
  if (kept?.source === pr.sourceCommit && kept.target === pr.targetCommit) {
    const { commits, firstParent } = kept
    return { id: pr.id, sourceRef: pr.sourceRef, targetRef: pr.targetRef, head: pr.sourceCommit, commits: new Set(commits), firstParent }
  }
  const result = await read(pr)
  const entry: Entry = {
    source: pr.sourceCommit,
    target: pr.targetCommit,
    commits: [...result.commits],
    firstParent: result.firstParent,
    savedAt: Date.now(),
  }
  // A full disk quota costs speed, not the answer.
  void browser.storage.local.set({ [key]: entry }).catch((error: unknown) => console.warn('Refined AzDO could not keep commits', error))
  return result
}

export async function dropOldCommits(): Promise<void> {
  const all = await browser.storage.local.get(null)
  const old = Object.entries(all).filter(([key, value]) => key.startsWith(PREFIX) && (value as Entry).savedAt < Date.now() - MAX_AGE_MS)
  await browser.storage.local.remove(old.map(([key]) => key))
}
