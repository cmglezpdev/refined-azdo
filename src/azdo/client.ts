import type { Change, Comment, Commit, Conflict, FileMap, Person, PullRequest, RepoRef, Thread, ThreadStatus, Vote } from '@/domain/model'
import type { Check, CheckKind, CheckState, Run, StageState } from '@/domain/prStatus'
import type { PrCommits } from '@/domain/stack'
import type { Revision } from '@/domain/blame'
import type { WorkTime } from '@/domain/workTime'

export class AzdoError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

/** Azure DevOps turned down a personal access token, because it expired or was revoked. */
export class TokenRejected extends AzdoError {
  constructor() {
    super(401, 'Azure DevOps turned down the token')
  }
}

type Lane = <T>(work: () => Promise<T>) => Promise<T>

function lane(maxParallel: number): Lane {
  let running = 0
  const queue: (() => void)[] = []
  return async (work) => {
    if (running >= maxParallel) await new Promise<void>((resolve) => queue.push(resolve))
    running++
    try {
      return await work()
    } finally {
      running--
      queue.shift()?.()
    }
  }
}

const main = lane(6)
/** For reads that grow with the number of open PRs. What the user waits for must not queue behind them. */
const background = lane(6)

interface RequestInit {
  method?: string
  body?: unknown
  accept?: string
  lane?: Lane
  /** A personal access token, sent in place of the sign-in cookies. */
  token?: string
}

async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
  const { token } = init
  const failure = (status: number, message: string) => (status === 401 && token ? new TokenRejected() : new AzdoError(status, message))
  return (init.lane ?? main)(async () => {
    const response = await fetch(url, {
      method: init.method ?? 'GET',
      // The service worker reads other organizations, where `same-origin` would send no cookies.
      credentials: token ? 'omit' : 'include',
      headers: {
        accept: init.accept ?? 'application/json',
        'content-type': 'application/json',
        // Without this, an expired session answers with a sign-in page instead of 401.
        'x-tfs-fedauthredirect': 'Suppress',
        ...(token && { authorization: `Basic ${btoa(`:${token}`)}` }),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    })
    const text = await response.text()
    if (!response.ok) throw failure(response.status, errorMessage(text) ?? `Azure DevOps answered ${response.status}`)
    if (init.accept === 'text/plain') return text as T
    if (response.status === 204) return null as T
    try {
      return JSON.parse(text) as T
    } catch {
      throw failure(401, 'Azure DevOps asked for a sign-in')
    }
  })
}

function errorMessage(body: string): string | undefined {
  try {
    return (JSON.parse(body) as { message?: string }).message
  } catch {
    return undefined
  }
}

const API_VERSION = '7.1'
const API = `api-version=${API_VERSION}`
/** For the endpoints that Azure DevOps still calls a preview. */
const PREVIEW_API = `api-version=${API_VERSION}-preview.1`

const projectApi = ({ orgUrl, project }: RepoRef) => `${orgUrl}/${encodeURIComponent(project)}/_apis`
const repoApi = (repoRef: RepoRef) => `${projectApi(repoRef)}/git/repositories/${encodeURIComponent(repoRef.repo)}`
const query = (values: Record<string, string | number | boolean>) =>
  Object.entries({ ...values, 'api-version': API_VERSION })
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&')

interface RawIdentity {
  id: string
  displayName: string
  _links?: { avatar?: { href?: string } }
}

const toPerson = (raw: RawIdentity): Person => ({ id: raw.id, name: raw.displayName, avatarUrl: raw._links?.avatar?.href ?? null })

/** Null when nobody is signed in. With `token`, the account that the token belongs to. */
export async function getMe(orgUrl: string, token?: string): Promise<{ id: string; name: string } | null> {
  const data = await request<{ authenticatedUser: { id: string; providerDisplayName: string; descriptor: string } }>(
    `${orgUrl}/_apis/connectionData`,
    { token },
  )
  const user = data.authenticatedUser
  return user.descriptor.startsWith('System:PublicAccess') ? null : { id: user.id, name: user.providerDisplayName }
}

/** Whether the token has the scope Code (Read). Any token passes `getMe`, but only one with that scope reads a PR. */
export async function canReadCode(orgUrl: string, token: string): Promise<boolean> {
  try {
    await request(`${orgUrl}/_apis/git/repositories?${API}`, { token })
    return true
  } catch (error) {
    if (error instanceof AzdoError && (error.status === 401 || error.status === 403)) return false
    throw error
  }
}

interface RawPullRequest {
  pullRequestId: number
  title: string
  description?: string
  status: PullRequest['status']
  isDraft?: boolean
  mergeStatus?: string
  /** `vote`: 10 approved, 5 approved with suggestions, 0 none, -5 waiting for the author, -10 rejected. */
  reviewers?: { id: string; vote: number; displayName: string; isRequired?: boolean }[]
  /** Left out when there are none. */
  labels?: { name: string; active: boolean }[]
  createdBy: RawIdentity
  autoCompleteSetBy?: RawIdentity
  sourceRefName: string
  targetRefName: string
  lastMergeSourceCommit?: { commitId: string }
  lastMergeTargetCommit?: { commitId: string }
  repository: { id: string; project: { id: string } }
}

const toVote = (vote: number): Vote => (vote > 0 ? 'approved' : vote === -5 ? 'waiting' : vote === -10 ? 'rejected' : 'none')

const toPullRequest = (repoRef: RepoRef, raw: RawPullRequest): PullRequest => ({
  id: raw.pullRequestId,
  repoRef,
  repoId: raw.repository.id,
  projectId: raw.repository.project.id,
  title: raw.title,
  description: raw.description ?? '',
  status: raw.status,
  tags: (raw.labels ?? []).filter((label) => label.active).map((label) => label.name),
  isDraft: raw.isDraft ?? false,
  hasConflicts: raw.mergeStatus === 'conflicts',
  autoComplete: raw.autoCompleteSetBy !== undefined,
  votes: {
    approved: (raw.reviewers ?? []).filter(({ vote }) => vote > 0).length,
    waiting: (raw.reviewers ?? []).filter(({ vote }) => vote === -5).length,
    rejected: (raw.reviewers ?? []).filter(({ vote }) => vote === -10).length,
  },
  reviewers: (raw.reviewers ?? []).map(({ id, vote }) => ({ id, vote: toVote(vote) })),
  requiredReviewers: (raw.reviewers ?? [])
    .filter(({ isRequired }) => isRequired)
    .map(({ displayName, vote }) => ({ name: displayName, vote: vote > 0 ? 'approved' : vote === -10 ? 'rejected' : 'none' })),
  author: toPerson(raw.createdBy),
  sourceRef: raw.sourceRefName,
  targetRef: raw.targetRefName,
  sourceCommit: raw.lastMergeSourceCommit?.commitId ?? '',
  targetCommit: raw.lastMergeTargetCommit?.commitId ?? '',
})

export const getPullRequest = async (repoRef: RepoRef, prId: number, token?: string) =>
  toPullRequest(repoRef, await request<RawPullRequest>(`${repoApi(repoRef)}/pullRequests/${prId}?${API}`, { token }))

/** Where the list of active PRs stops. */
export const ACTIVE_LIMIT = 200

export async function getActivePullRequests(repoRef: RepoRef): Promise<PullRequest[]> {
  const url = `${repoApi(repoRef)}/pullrequests?${query({ 'searchCriteria.status': 'active', $top: ACTIVE_LIMIT })}`
  const { value } = await request<{ value: RawPullRequest[] }>(url)
  return value.map((raw) => toPullRequest(repoRef, raw))
}

interface RawThread {
  id: number
  status?: string
  isDeleted?: boolean
  threadContext?: { filePath?: string; rightFileStart?: { line: number }; leftFileStart?: { line: number } } | null
  comments: { id: number; author: RawIdentity; content?: string; publishedDate: string; commentType: string; isDeleted?: boolean }[]
}

const STATUSES: ThreadStatus[] = ['active', 'pending', 'fixed', 'wontFix', 'closed', 'byDesign']

/** Discussion threads only. System entries such as votes and pushes are left out. */
export async function getThreads(repoRef: RepoRef, prId: number): Promise<Thread[]> {
  const { value } = await request<{ value: RawThread[] }>(`${repoApi(repoRef)}/pullRequests/${prId}/threads?${API}`)
  return value.flatMap((raw) => {
    const [first, ...rest] = raw.comments
      .filter((comment) => comment.commentType !== 'system' && !comment.isDeleted)
      .map((comment): Comment => ({
        id: comment.id,
        author: toPerson(comment.author),
        text: comment.content ?? '',
        date: comment.publishedDate,
      }))
    if (raw.isDeleted || !first) return []
    const path = raw.threadContext?.filePath
    const line = raw.threadContext?.rightFileStart?.line ?? raw.threadContext?.leftFileStart?.line ?? null
    return [{ id: raw.id, status: STATUSES.find((s) => s === raw.status) ?? 'unknown', file: path ? { path, line } : null, comments: [first, ...rest] }]
  })
}

export const setThreadStatus = (repoRef: RepoRef, prId: number, threadId: number, status: ThreadStatus) =>
  request(`${repoApi(repoRef)}/pullRequests/${prId}/threads/${threadId}?${API}`, { method: 'PATCH', body: { status } })

const CHANGES: Record<string, Change> = {
  add: 'added',
  edit: 'edited',
  delete: 'deleted',
  rename: 'renamed',
  file: 'a file',
  directory: 'a directory',
}

/** `editDelete` is edited on the source and deleted on the target. `rename1to2` and `rename2to1` are renames on both. */
function toChanges(conflictType: string): Conflict['changes'] {
  const [source, target] = conflictType.replace(/[12]to[12]$/, 'Rename').split(/(?=[A-Z])/).map((word) => CHANGES[word.toLowerCase()])
  return source && target ? { source, target } : null
}

export async function getConflicts({ repoRef, id }: PullRequest): Promise<Conflict[]> {
  const url = `${repoApi(repoRef)}/pullRequests/${id}/conflicts?excludeResolved=true&$top=500&${PREVIEW_API}`
  const { value } = await request<{ value: { conflictType: string; conflictPath: string }[] }>(url)
  return value.map(({ conflictType, conflictPath }) => ({ path: conflictPath, changes: toChanges(conflictType) }))
}

interface RawCommit {
  commitId: string
  comment: string
  author: { name: string; date: string }
}

const toCommit = (raw: RawCommit): Commit => ({ id: raw.commitId, author: raw.author.name, date: raw.author.date, message: raw.comment })

const commitVersion = (name: string, commit: string) => ({
  [`searchCriteria.${name}.version`]: commit,
  [`searchCriteria.${name}.versionType`]: 'commit',
})

/** Commits in `head` that `base` does not have, newest first. */
async function getCommitsBetween(repoRef: RepoRef, base: string, head: string, extra: Record<string, string> = {}, lane = main): Promise<Commit[]> {
  const url = `${repoApi(repoRef)}/commits?${query({
    ...commitVersion('itemVersion', base),
    ...commitVersion('compareVersion', head),
    'searchCriteria.$top': 1000,
    ...extra,
  })}`
  return (await request<{ value: RawCommit[] }>(url, { lane })).value.map(toCommit)
}

export async function getPrCommits(pr: PullRequest): Promise<PrCommits> {
  const [all, firstParent] = await Promise.all([
    getCommitsBetween(pr.repoRef, pr.targetCommit, pr.sourceCommit, {}, background),
    getCommitsBetween(pr.repoRef, pr.targetCommit, pr.sourceCommit, { 'searchCriteria.historyMode': 'firstParent' }, background),
  ])
  return {
    id: pr.id,
    sourceRef: pr.sourceRef,
    targetRef: pr.targetRef,
    head: pr.sourceCommit,
    commits: new Set(all.map((commit) => commit.id)),
    firstParent: firstParent.map((commit) => commit.id),
  }
}

export const getCommitsTouching = (pr: PullRequest, path: string) =>
  getCommitsBetween(pr.repoRef, pr.targetCommit, pr.sourceCommit, { 'searchCriteria.itemPath': path })

export interface Diff {
  mergeBase: string
  /** Changed file path to its new blob id, null when deleted. */
  files: FileMap
}

/** What `head` changed since it left `base`, as the PR Files tab shows it. */
export async function getDiff(repoRef: RepoRef, base: string, head: string): Promise<Diff> {
  const url = `${repoApi(repoRef)}/diffs/commits?${query({
    diffCommonCommit: true,
    $top: 2000,
    baseVersion: base,
    baseVersionType: 'commit',
    targetVersion: head,
    targetVersionType: 'commit',
  })}`
  const raw = await request<{ commonCommit: string; changes: { changeType: string; item: { path: string; objectId: string; isFolder?: boolean } }[] }>(url)
  const files = raw.changes
    .filter((change) => !change.item.isFolder)
    .map((change) => [change.item.path, change.changeType.includes('delete') ? null : change.item.objectId] as const)
  return { mergeBase: raw.commonCommit, files: new Map(files) }
}

const itemsAt = (commit: string) => ({ 'versionDescriptor.version': commit, 'versionDescriptor.versionType': 'commit' })

export async function getRepoFiles(repoRef: RepoRef, commit: string): Promise<string[]> {
  const url = `${repoApi(repoRef)}/items?${query({ recursionLevel: 'Full', ...itemsAt(commit) })}`
  const { value } = await request<{ value: { path: string; isFolder?: boolean }[] }>(url)
  return value.filter((item) => !item.isFolder).map((item) => item.path)
}

export const getFileText = (repoRef: RepoRef, commit: string, path: string) =>
  request<string>(`${repoApi(repoRef)}/items?${query({ path, ...itemsAt(commit) })}`, { accept: 'text/plain' })

export async function getFileHistory(repoRef: RepoRef, commit: string, path: string, skip: number, top: number): Promise<Commit[]> {
  const url = `${repoApi(repoRef)}/commits?${query({
    ...commitVersion('itemVersion', commit),
    'searchCriteria.itemPath': path,
    'searchCriteria.$skip': skip,
    'searchCriteria.$top': top,
  })}`
  return (await request<{ value: RawCommit[] }>(url)).value.map(toCommit)
}

export interface Move {
  /** The commit before the move, and where the file was in it. */
  from: { path: string; commit: string }
  oldBlob: string
  newBlob: string
}

/** Null when the commit did not move a file to this path. */
export async function getMove(repoRef: RepoRef, commit: string, path: string): Promise<Move | null> {
  const { parents, changes } = await request<{
    parents: string[]
    changes: { item: { path: string; objectId: string; originalObjectId?: string }; sourceServerItem?: string }[]
  }>(`${repoApi(repoRef)}/commits/${commit}?${query({ changeCount: 5000 })}`)
  const change = changes.find(({ item }) => item.path === path)
  if (!change?.sourceServerItem || !change.item.originalObjectId || !parents[0]) return null
  return { from: { path: change.sourceServerItem, commit: parents[0] }, oldBlob: change.item.originalObjectId, newBlob: change.item.objectId }
}

const ANNOTATE = 'ms.vss-code-web.annotate-git-diffs-data-provider'
const UNCHANGED = 0

interface RawRevision {
  mObjectId: string
  diffs: { oObjectId: string | null; diff: { blocks: { changeType: number; oLine: number; mLine: number; mLinesCount: number }[] } }[]
}

/** The line diffs behind the Blame page. Azure DevOps has no public blame API, so this calls the one its own page uses. */
export async function getRevisions(pr: PullRequest, path: string, commits: string[]): Promise<Revision[]> {
  const url = `${pr.repoRef.orgUrl}/_apis/Contribution/HierarchyQuery/project/${pr.projectId}?${PREVIEW_API}`
  const body = {
    contributionIds: [ANNOTATE],
    dataProviderContext: { properties: { path, repositoryId: pr.repoId, versions: commits.map((commit) => `GC${commit}`) } },
  }
  const { dataProviders } = await request<{ dataProviders: { [ANNOTATE]?: RawRevision[] } }>(url, { method: 'POST', body })
  return (dataProviders[ANNOTATE] ?? []).map((raw, index) => ({
    commitId: commits[index]!,
    blobId: raw.mObjectId,
    parents: raw.diffs.map(({ oObjectId, diff }) => ({
      blobId: oObjectId,
      unchanged: diff.blocks
        .filter((block) => block.changeType === UNCHANGED)
        .map((block) => ({ parentLine: block.oLine, line: block.mLine, count: block.mLinesCount })),
    })),
  }))
}

const ESTIMATE = 'Microsoft.VSTS.Scheduling.OriginalEstimate'
const COMPLETED = 'Microsoft.VSTS.Scheduling.CompletedWork'

/** Without the work items that the user cannot read. */
export async function getWorkTimes(repoRef: RepoRef, ids: number[]): Promise<ReadonlyMap<number, WorkTime>> {
  const url = `${projectApi(repoRef)}/wit/workitems?${query({ ids: ids.join(), fields: [ESTIMATE, COMPLETED].join(), errorPolicy: 'omit' })}`
  const { value } = await request<{ value: ({ id: number; fields: { [ESTIMATE]?: number; [COMPLETED]?: number } } | null)[] }>(url)
  return new Map(
    value.flatMap((item) => (item ? [[item.id, { spent: item.fields[COMPLETED] ?? null, estimate: item.fields[ESTIMATE] ?? null }] as const] : [])),
  )
}

export interface CheckFailure {
  name: string
  url: string
  /** Error lines, or the end of the failed step's log when the step reported none. */
  details: string[]
}

interface RawPolicyEvaluation {
  status: 'queued' | 'running' | 'approved' | 'rejected' | 'notApplicable' | 'broken'
  configuration: {
    isEnabled: boolean
    isBlocking?: boolean
    type: { id: string; displayName: string }
    settings?: { displayName?: string; minimumApproverCount?: number; defaultDisplayName?: string; statusName?: string; buildDefinitionId?: number }
  }
  /** `buildId` is 0 while no build was queued. */
  context?: { buildId?: number; buildDefinitionName?: string | null; isExpired?: boolean }
}

/** The ids of the built-in policy types. They are the same in every organization. */
const POLICY_TYPE = {
  workItemLinking: '40e92b44-2fe1-4dd6-b3d8-74a9c21d0c6e',
  minimumReviewers: 'fa4e907d-c16b-4a4c-9dfa-4906e5d171dd',
  requiredReviewers: 'fd2167ab-b0be-447a-8ec8-39368250530e',
  commentResolution: 'c6a1889d-b943-4856-b76f-9e46bb6b0df2',
  build: '0609b952-1397-4640-95ec-e00a01b2c241',
  status: 'cbdc66da-9728-4af8-aada-9a5a32e4a226',
}

const POLICY_KINDS: Record<string, CheckKind> = {
  [POLICY_TYPE.workItemLinking]: 'workItems',
  [POLICY_TYPE.minimumReviewers]: 'reviewers',
  [POLICY_TYPE.requiredReviewers]: 'reviewers',
  [POLICY_TYPE.commentResolution]: 'comments',
  [POLICY_TYPE.build]: 'build',
  [POLICY_TYPE.status]: 'status',
}

/** Worded as the PR page words them. */
function checkName(kind: CheckKind, { configuration: { type, settings }, context }: RawPolicyEvaluation, pipelines: ReadonlyMap<number, string>): string {
  if (kind === 'workItems') return 'Work items must be linked'
  if (kind === 'comments') return 'Comments must be resolved'
  if (type.id === POLICY_TYPE.minimumReviewers) {
    const count = settings?.minimumApproverCount ?? 1
    return `At least ${count} ${count === 1 ? 'reviewer' : 'reviewers'} must approve`
  }
  if (kind === 'build') return settings?.displayName || context?.buildDefinitionName || pipelines.get(settings?.buildDefinitionId ?? 0) || type.displayName
  if (kind === 'status') return settings?.defaultDisplayName || settings?.statusName || type.displayName
  return type.displayName
}

/** Null for a policy that does not apply to the PR. */
function checkState(kind: CheckKind, { status, context }: RawPolicyEvaluation): CheckState | null {
  if (status === 'notApplicable') return null
  if (status === 'rejected' || status === 'broken') return 'failed'
  if (kind === 'build' && context?.isExpired) return 'expired'
  if (status === 'approved') return 'passed'
  // Other policies queue and run while they wait for people.
  if (kind !== 'build') return 'pending'
  if (status === 'running') return 'running'
  return context?.buildId ? 'queued' : 'pending'
}

/** `pipelines` names the build definitions, for a build policy that has not run yet. */
export function toCheck(raw: RawPolicyEvaluation, pipelines: ReadonlyMap<number, string> = new Map()): Check | null {
  const kind = POLICY_KINDS[raw.configuration.type.id] ?? 'other'
  const state = checkState(kind, raw)
  if (!raw.configuration.isEnabled || state === null) return null
  return { kind, name: checkName(kind, raw, pipelines), required: raw.configuration.isBlocking ?? false, state, buildId: raw.context?.buildId || null }
}

interface TimelineRecord {
  id: string
  parentId: string | null
  name: string
  type: string
  order?: number
  state: 'pending' | 'inProgress' | 'completed'
  result?: string | null
  log?: { id: number } | null
  issues?: { type: string; message: string }[] | null
}

const STAGE_RESULTS: Record<string, StageState> = {
  succeeded: 'passed',
  succeededWithIssues: 'passed',
  failed: 'failed',
  canceled: 'canceled',
  abandoned: 'canceled',
  skipped: 'skipped',
}

function stageState(record: TimelineRecord, records: TimelineRecord[]): StageState {
  if (record.state === 'pending') return 'pending'
  if (record.state === 'completed') return STAGE_RESULTS[record.result ?? ''] ?? 'passed'
  const below = (id: string): TimelineRecord[] => records.filter((child) => child.parentId === id).flatMap((child) => [child, ...below(child.id)])
  const inside = below(record.id)
  const jobs = inside.filter((child) => child.type === 'Job')
  const approval = inside.some((child) => child.type === 'Checkpoint' && child.state !== 'completed')
  return approval || (jobs.length > 0 && jobs.every((job) => job.state === 'pending')) ? 'waiting' : 'running'
}

/** Steps that every job runs, which say nothing about where this build is. */
const JOB_PLUMBING = /^(Initialize job|Finalize Job|Post-job: .*|Report build status)$/

/**
 * The level of the timeline that has more than one step: stages, else jobs, else the tasks of the one job.
 * A pipeline written without stages still has one stage, named `__default`.
 */
export function toRun(timeline: { records: TimelineRecord[] } | null): Run {
  const records = timeline?.records ?? []
  const of = (type: string) => records.filter((record) => record.type === type)
  const [stages, jobs] = [of('Stage'), of('Job')]
  const steps = stages.length > 1 ? stages : jobs.length > 1 ? jobs : of('Task').filter((task) => !JOB_PLUMBING.test(task.name))
  return {
    stages: steps.toSorted((a, b) => (a.order ?? 0) - (b.order ?? 0)).map((step) => ({ name: step.name, state: stageState(step, records) })),
  }
}

const LOG_TAIL_LINES = 40

/** Colors, and the time that Azure DevOps puts before each log line. */
const LOG_NOISE = /\u001b\[[0-9;]*m|^\d{4}-\d\d-\d\dT[\d:.]+Z ?/g

async function getChecksOn(pr: PullRequest, lane: Lane): Promise<Check[]> {
  const artifact = `vstfs:///CodeReview/CodeReviewId/${pr.projectId}/${pr.id}`
  const url = `${projectApi(pr.repoRef)}/policy/evaluations?artifactId=${encodeURIComponent(artifact)}&${PREVIEW_API}`
  const { value } = await request<{ value: RawPolicyEvaluation[] }>(url, { lane })
  // A build that never ran has no name in its evaluation. The PR page shows its pipeline's name.
  const unnamed = value.flatMap(({ configuration: { type, settings }, context }) =>
    POLICY_KINDS[type.id] === 'build' && !settings?.displayName && !context?.buildDefinitionName && settings?.buildDefinitionId ? [settings.buildDefinitionId] : [],
  )
  const pipelines = new Map<number, string>()
  if (unnamed.length > 0) {
    const definitions = `${projectApi(pr.repoRef)}/build/definitions?${query({ definitionIds: [...new Set(unnamed)].join() })}`
    const found = await request<{ value: { id: number; name: string }[] }>(definitions, { lane }).catch(() => ({ value: [] }))
    for (const { id, name } of found.value) pipelines.set(id, name)
  }
  const checks = value.flatMap((raw) => toCheck(raw, pipelines) ?? [])
  // Two policies of one type on overlapping scopes read the same. The PR page shows them once.
  const row = ({ kind, name, required, state, buildId }: Check) => JSON.stringify([kind, name, required, state, buildId])
  return checks.filter((check, at) => checks.findIndex((other) => row(other) === row(check)) === at)
}

/** The branch policies of a PR. Read for each row of a list, so it waits behind what the user asked for. */
export const getChecks = (pr: PullRequest) => getChecksOn(pr, background)

const buildApi = (repoRef: RepoRef, buildId: number) => `${projectApi(repoRef)}/build/builds/${buildId}`

export const buildUrl = (repoRef: RepoRef, buildId: number) => `${repoRef.orgUrl}/${encodeURIComponent(repoRef.project)}/_build/results?buildId=${buildId}`

export const getRun = async (repoRef: RepoRef, buildId: number): Promise<Run> =>
  toRun(await request<{ records: TimelineRecord[] } | null>(`${buildApi(repoRef, buildId)}/timeline?${API}`, { lane: background }))

export async function getFailedChecks(pr: PullRequest): Promise<CheckFailure[]> {
  const failed = (await getChecksOn(pr, main)).filter((check) => check.state === 'failed' && check.buildId !== null)
  return Promise.all(failed.map((check) => getBuildFailure(pr.repoRef, check.name, check.buildId!)))
}

async function getBuildFailure(repoRef: RepoRef, name: string, buildId: number): Promise<CheckFailure> {
  const build = buildApi(repoRef, buildId)
  const timeline = await request<{ records: TimelineRecord[] } | null>(`${build}/timeline?${API}`)
  return {
    name,
    url: buildUrl(repoRef, buildId),
    details: timeline ? await getFailedSteps(build, timeline.records) : await getValidationErrors(build),
  }
}

async function getFailedSteps(build: string, records: TimelineRecord[]): Promise<string[]> {
  const failed = records.filter((record) => record.result === 'failed' || record.result === 'canceled')
  const tasks = failed.filter((record) => record.type === 'Task' && record.result === 'failed')
  // A lost agent or a timeout fails the job and no step in it.
  if (tasks.length === 0) return failed.flatMap((record) => errorsOf(record).map((error) => `${record.name}: ${error}`))
  const details = await Promise.all(
    tasks.map(async (task) => {
      const errors = errorsOf(task)
      if (errors.length > 0 || !task.log) return [`${task.name}:`, ...errors]
      const log = await request<string>(`${build}/logs/${task.log.id}?${API}`, { accept: 'text/plain' })
      const tail = log.trimEnd().split(/\r?\n/).slice(-LOG_TAIL_LINES)
      return [`${task.name}:`, ...tail.map((line) => line.replace(LOG_NOISE, ''))]
    }),
  )
  return details.flat()
}

const errorsOf = (record: TimelineRecord) => [
  ...new Set((record.issues ?? []).filter((issue) => issue.type === 'error').map((issue) => issue.message)),
]

/** A build with a broken pipeline file never starts. It has no timeline, only these. */
async function getValidationErrors(build: string): Promise<string[]> {
  const { validationResults } = await request<{ validationResults?: { result: string; message: string }[] }>(`${build}?${API}`)
  return (validationResults ?? []).filter(({ result }) => result === 'error').map(({ message }) => message)
}
