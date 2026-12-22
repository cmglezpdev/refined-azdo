import { keepPreviousData, QueryClient, useInfiniteQuery, useQueries, useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useRef } from 'react'
import { SECOND } from '@/constants'
import { joinHistory, traceLines, type Origin } from '@/domain/blame'
import type { Commit, PullRequest, RepoRef, Thread } from '@/domain/model'
import { parseOrg } from './org'
import { classifyFiles, type FileOwner } from '@/domain/ownership'
import { awaitsBuild, isFinished, requiredCounts, withRequiredReviewers, type Check, type Run } from '@/domain/prStatus'
import { buildStack, type Dependency, type PrCommits, type Stack } from '@/domain/stack'
import * as azdo from './client'
import { cachedPrCommits } from './commitCache'
import { firstStep, readStep, type FileVersion, type HistoryPage, type HistoryStep } from './history'
import { getPullRequestFromOtherOrg } from './otherOrg'

export type { FileVersion }

const FOREVER = { staleTime: Infinity, gcTime: 10 * 60 * SECOND }

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30 * SECOND,
      retry: (failures, error) => failures < 2 && !(error instanceof azdo.AzdoError && error.status < 500),
    },
  },
})

export const keys = {
  me: (orgUrl: string) => ['me', orgUrl] as const,
  pr: (repoRef: RepoRef, prId: number) => ['pr', repoRef, prId] as const,
  activePrs: (repoRef: RepoRef) => ['active-prs', repoRef] as const,
  threads: (repoRef: RepoRef, prId: number) => ['threads', repoRef, prId] as const,
}

/** `data` is null when nobody is signed in and undefined while it loads. */
export const useMe = (orgUrl: string, enabled = true) =>
  useQuery({ queryKey: keys.me(orgUrl), queryFn: () => azdo.getMe(orgUrl), ...FOREVER, enabled })

const isPageOrg = (orgUrl: string) => orgUrl.toLowerCase() === parseOrg(location.href)?.url.toLowerCase()

/** The page reads its own organization. Another one goes through the service worker, which may hold a token for it. */
const prQuery = (repoRef: RepoRef, prId: number) => ({
  queryKey: keys.pr(repoRef, prId),
  queryFn: () => (isPageOrg(repoRef.orgUrl) ? azdo.getPullRequest : getPullRequestFromOtherOrg)(repoRef, prId),
})

export const usePullRequest = (repoRef: RepoRef, prId: number, enabled = true) => useQuery({ ...prQuery(repoRef, prId), enabled })

export type PrState =
  | { kind: 'loading' }
  | { kind: 'known'; pr: PullRequest }
  | { kind: 'signed-out' }
  /** The token saved for the organization expired or was revoked. */
  | { kind: 'token-rejected' }
  | { kind: 'failed'; status: number | null }

function toPrState({ data, error }: { data?: PullRequest; error: Error | null }): PrState {
  // The data that an error leaves behind is old.
  if (error) {
    if (error instanceof azdo.TokenRejected) return { kind: 'token-rejected' }
    const status = error instanceof azdo.AzdoError ? error.status : null
    return status === 401 ? { kind: 'signed-out' } : { kind: 'failed', status }
  }
  return data ? { kind: 'known', pr: data } : { kind: 'loading' }
}

export function usePrStates(prs: { repoRef: RepoRef; prId: number }[]): PrState[] {
  const queries = prs.map(({ repoRef, prId }) => prQuery(repoRef, prId))
  const settled = useRef(new Map<string, PrState>())
  const states = useQueries({ queries }).map((result, index): [string, PrState] => {
    const key = JSON.stringify(queries[index]!.queryKey)
    const state = toPrState(result)
    // A query that failed forgets its error while it runs again. Its row must not blink on each return to the tab.
    return [key, state.kind === 'loading' ? (settled.current.get(key) ?? state) : state]
  })
  useEffect(() => {
    settled.current = new Map(states)
  })
  return states.map(([, state]) => state)
}

const threadsQuery = (repoRef: RepoRef, prId: number) => ({ queryKey: keys.threads(repoRef, prId), queryFn: () => azdo.getThreads(repoRef, prId) })

export const useThreads = (repoRef: RepoRef, prId: number) => useQuery(threadsQuery(repoRef, prId))

/** The threads of many PRs, without the PRs that are loading or failed. `prIds` has no duplicates. */
export const useThreadsOf = (repoRef: RepoRef, prIds: number[]): ReadonlyMap<number, Thread[]> =>
  useQueries({
    queries: prIds.map((prId) => threadsQuery(repoRef, prId)),
    combine: (results) => new Map(results.flatMap(({ data }, index) => (data ? [[prIds[index]!, data] as const] : []))),
  })

export const useActivePullRequests = (repoRef: RepoRef, enabled = true) =>
  useQuery({ queryKey: keys.activePrs(repoRef), queryFn: () => azdo.getActivePullRequests(repoRef), staleTime: 60 * SECOND, enabled })

/** The active PRs, plus those of `prIds` that are not among them. The active list stops at 200. */
export function useKnownPullRequests(repoRef: RepoRef, prIds: number[]): ReadonlyMap<number, PullRequest> {
  const active = useActivePullRequests(repoRef)
  const listed = new Map(active.data?.map((pr) => [pr.id, pr]))
  const others = useQueries({
    queries: active.isPending ? [] : prIds.filter((prId) => !listed.has(prId)).map((prId) => prQuery(repoRef, prId)),
    combine: (results) => results.flatMap(({ data }) => (data ? [data] : [])),
  })
  for (const pr of others) listed.set(pr.id, pr)
  return listed
}

const prCommitsQuery = (pr: PullRequest) => ({
  queryKey: ['pr-commits', pr.repoId, pr.id, pr.sourceCommit, pr.targetCommit],
  queryFn: () => cachedPrCommits(pr, azdo.getPrCommits),
  ...FOREVER,
})

/** The commits of one PR, open or not. */
export const usePrCommits = (pr: PullRequest) =>
  useQuery({ ...prCommitsQuery(pr), enabled: Boolean(pr.sourceCommit && pr.targetCommit) }).data

const checksQuery = (pr: PullRequest) => ({ queryKey: ['checks', pr.repoRef, pr.id, pr.sourceCommit], queryFn: () => azdo.getChecks(pr) })

/** The required checks of each PR. Undefined for one that is loading or could not be read. */
export const useRequiredChecks = (prs: PullRequest[]) =>
  useQueries({ queries: prs.map((pr) => ({ ...checksQuery(pr), select: (checks: Check[]) => requiredCounts(withRequiredReviewers(pr, checks)) })) }).map((result) => result.data)

/** The policies of a PR. Read again while a build runs, because nobody reloads a list to see it finish. */
export const useChecks = (pr: PullRequest) =>
  useQuery({ ...checksQuery(pr), refetchInterval: ({ state }) => (state.data?.some(awaitsBuild) ? 30 * SECOND : false) })

/** The stages of these builds, by build id, without the ones that are loading or failed. */
export const useRuns = (repoRef: RepoRef, buildIds: number[]): ReadonlyMap<number, Run> =>
  useQueries({
    queries: buildIds.map((buildId) => ({
      queryKey: ['run', repoRef, buildId],
      queryFn: () => azdo.getRun(repoRef, buildId),
      refetchInterval: ({ state }: { state: { data?: Run } }) => (state.data && isFinished(state.data) ? false : 15 * SECOND),
    })),
    combine: (results) => new Map(results.flatMap(({ data }, index) => (data ? [[buildIds[index]!, data] as const] : []))),
  })

export interface RepoStack {
  stack: Stack
  prs: ReadonlyMap<number, PullRequest>
  commits: ReadonlyMap<number, PrCommits>
}

/** How the repo's active PRs depend on each other. Undefined until every PR's commits are read. */
export function useStack(repoRef: RepoRef, enabled = true): RepoStack | undefined {
  const { data: prs } = useActivePullRequests(repoRef, enabled)
  const readable = (prs ?? []).filter((pr) => pr.sourceCommit && pr.targetCommit)
  return useQueries({
    queries: readable.map(prCommitsQuery),
    combine: (results) => {
      if (!prs || results.some((result) => result.isPending)) return undefined
      const commits = results.flatMap((result) => (result.data ? [result.data] : []))
      return {
        stack: buildStack(commits),
        prs: new Map(prs.map((pr) => [pr.id, pr])),
        commits: new Map(commits.map((entry) => [entry.id, entry])),
      }
    },
  })
}

export interface Ownership {
  /** The open PRs whose commits are inside this one. */
  dependencies: Dependency[]
  files: ReadonlyMap<string, FileOwner>
  /** The other PR that a commit came from, or null when it is this PR's own or already on the target. */
  otherPrOf: (commit: string) => number | null
}

/** Which of this PR's changes belong to other open PRs merged into it. Undefined while it loads. */
export function useOwnership(pr: PullRequest | undefined): Ownership | undefined {
  const repoRef = pr?.repoRef ?? { orgUrl: '', project: '', repo: '' }
  const repoStack = useStack(repoRef, Boolean(pr))
  const dependencies = (pr && repoStack?.stack.dependencies.get(pr.id)?.filter((dependency) => dependency.via === 'contains')) ?? []
  const diff = useDiff(repoRef, pr?.targetCommit, dependencies.length > 0 ? pr?.sourceCommit : undefined)
  return useQuery({
    queryKey: ['ownership', repoRef, pr?.id, pr?.sourceCommit, pr?.targetCommit, dependencies.map((d) => [d.prId, d.commits[0]])],
    queryFn: async (): Promise<Ownership> => {
      const { stack, commits } = repoStack!
      const otherPrOf = (commit: string) => {
        const owner = stack.ownerOf.get(commit)
        return owner === undefined || owner === pr!.id ? null : owner
      }
      if (dependencies.length === 0) return { dependencies, files: new Map(), otherPrOf }
      const mine = commits.get(pr!.id)!
      const theirs = await Promise.all(
        dependencies.map(async ({ prId, commits: shared }) => {
          const merged = commits.get(prId)!.firstParent.find((commit) => mine.commits.has(commit)) ?? shared[0]!
          return { prId, files: (await azdo.getDiff(repoRef, pr!.targetCommit, merged)).files }
        }),
      )
      const files = classifyFiles(diff.data!.files, theirs)
      // A file can differ from the other PR's copy only because the target moved on. Its commits settle it.
      await Promise.all(
        [...files].map(async ([path, owner]) => {
          if (owner.kind !== 'mixed') return
          const touching = await azdo.getCommitsTouching(pr!, path).catch((error: unknown) => {
            // The target does not have the file, so the target cannot be why the copies differ.
            if (error instanceof azdo.AzdoError && error.status === 404) return []
            throw error
          })
          if (touching.length > 0 && touching.every((commit) => otherPrOf(commit.id) !== null)) files.set(path, { ...owner, kind: 'theirs' })
        }),
      )
      return { dependencies, files, otherPrOf }
    },
    enabled: Boolean(pr && repoStack?.commits.has(pr.id) && (dependencies.length === 0 || diff.data)),
    ...FOREVER,
  }).data
}

export const useDiff = (repoRef: RepoRef, base: string | undefined, head: string | undefined) =>
  useQuery({
    queryKey: ['diff', repoRef, base, head],
    queryFn: () => azdo.getDiff(repoRef, base!, head!),
    enabled: Boolean(base && head),
    ...FOREVER,
  })

export const useRepoFiles = (repoRef: RepoRef, commit: string | undefined, enabled: boolean) =>
  useQuery({
    queryKey: ['repo-files', repoRef, commit],
    queryFn: () => azdo.getRepoFiles(repoRef, commit!),
    enabled: enabled && Boolean(commit),
    ...FOREVER,
  })

export const useWorkTimes = (repoRef: RepoRef, ids: number[]) =>
  useQuery({
    queryKey: ['work-times', repoRef, ids],
    queryFn: () => azdo.getWorkTimes(repoRef, ids),
    enabled: ids.length > 0,
    // The user logs time in another tab and comes back to see it.
    staleTime: 0,
    placeholderData: keepPreviousData,
  })

export interface FileBlame {
  /** One per line, from line 1 to `lineCount`. Undefined until the first commits are read. */
  origins: Origin[] | undefined
  commits: ReadonlyMap<string, Commit>
  /** The oldest commit with the file, at this path or one it was moved from. Null until the whole history is read. */
  firstCommit: string | null
  /** True once `isEnough` holds or the whole history is read. */
  done: boolean
  error: Error | null
  retry: () => void
}

const blameQuery = (pr: PullRequest, { path, commit }: FileVersion) => ({
  queryKey: ['blame', pr.repoId, commit, path],
  queryFn: ({ pageParam: step }: { pageParam: HistoryStep }) => readStep(pr, step),
  initialPageParam: firstStep({ path, commit }),
  getNextPageParam: (last: HistoryPage) => last.next,
  ...FOREVER,
})

/** Reads the newest part of each file's history, so a click on a line that changed lately shows its note at once. */
export function usePrefetchBlame(pr: PullRequest | undefined, versions: FileVersion[]) {
  useEffect(() => {
    if (pr) for (const version of versions) void queryClient.prefetchInfiniteQuery(blameQuery(pr, version))
  }, [pr, versions])
}

/**
 * Who wrote the first `lineCount` lines of a file version. Reads its history in batches, newest first, and
 * stops when `isEnough` says the lines that matter are known.
 */
export function useBlame(
  pr: PullRequest,
  version: FileVersion,
  lineCount: number,
  isEnough: (origins: Origin[]) => boolean,
  enabled = true,
): FileBlame {
  const { data, error, hasNextPage, isFetching, fetchNextPage, refetch, isFetchNextPageError } = useInfiniteQuery({ ...blameQuery(pr, version), enabled })
  const pages = data?.pages
  const origins = useMemo(() => {
    const revisions = joinHistory(pages ?? [])
    return revisions.length > 0 ? traceLines(revisions, lineCount) : undefined
  }, [pages, lineCount])
  const commits = useMemo(() => new Map(pages?.flatMap((page) => page.commits.map((entry) => [entry.id, entry] as const))), [pages])
  const done = pages !== undefined && (!hasNextPage || (origins !== undefined && isEnough(origins)))
  const needsMore = enabled && pages !== undefined && !done && !isFetching && !error
  useEffect(() => {
    if (needsMore) void fetchNextPage()
  }, [needsMore, fetchNextPage])
  const firstCommit = (!hasNextPage && pages?.flatMap((page) => page.commits).at(-1)?.id) || null
  return { origins, commits, firstCommit, done, error, retry: () => void (isFetchNextPageError ? fetchNextPage() : refetch()) }
}
