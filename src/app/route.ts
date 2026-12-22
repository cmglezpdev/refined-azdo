import type { RepoRef } from '@/domain/model'
import { parseOrg } from '@/azdo/org'

export type PrTab = 'overview' | 'files' | 'updates' | 'commits' | 'conflicts'

export type PrListTab = 'mine' | 'active' | 'completed' | 'abandoned'

export type Route =
  /** `tab` is null when the URL names none. Azure DevOps then opens on Mine, or on Active for a visitor. */
  | { kind: 'pr-list'; repoRef: RepoRef; tab: PrListTab | null }
  | { kind: 'pr'; repoRef: RepoRef; prId: number; tab: PrTab; filePath: string | null; threadId: number | null }
  | { kind: 'other' }

const REPO_PATH = /^\/(?:(?<project>[^/]+)\/)?_git\/(?<repo>[^/]+)(?<rest>\/.*)?$/

export function parseRoute(href: string): Route {
  const url = new URL(href)
  const org = parseOrg(href)
  if (!org) return { kind: 'other' }
  const orgUrl = org.url
  const path = url.pathname.slice(url.hostname === 'dev.azure.com' ? org.name.length + 1 : 0).replace(/^\/DefaultCollection(?=\/)/i, '')
  const match = REPO_PATH.exec(path)?.groups
  if (!match?.repo) return { kind: 'other' }
  const repo = decodeURIComponent(match.repo)
  // Azure DevOps drops the project from the URL when the repo has the same name.
  const repoRef = { orgUrl, project: match.project ? decodeURIComponent(match.project) : repo, repo }
  const rest = match.rest ?? ''
  if (/^\/pullrequests\/?$/i.test(rest)) {
    return { kind: 'pr-list', repoRef, tab: url.searchParams.get('_a') as PrListTab | null }
  }
  const prId = /^\/pullrequest\/(\d+)/i.exec(rest)?.[1]
  if (!prId) return { kind: 'other' }
  return {
    kind: 'pr',
    repoRef,
    prId: Number(prId),
    tab: (url.searchParams.get('_a') as PrTab | null) ?? 'overview',
    filePath: url.searchParams.get('path'),
    threadId: Number(url.searchParams.get('discussionId')) || null,
  }
}

export const repoUrl = ({ orgUrl, project, repo }: RepoRef) =>
  `${orgUrl}/${encodeURIComponent(project)}/_git/${encodeURIComponent(repo)}`

export const prUrl = (repoRef: RepoRef, prId: number) => `${repoUrl(repoRef)}/pullrequest/${prId}`
