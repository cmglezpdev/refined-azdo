import type { PullRequest, RequiredChecks } from './model'

/** In the order that a PR passes them. */
export const CHECK_KINDS = ['workItems', 'reviewers', 'comments', 'build', 'status', 'other'] as const
export type CheckKind = (typeof CHECK_KINDS)[number]

export type CheckState = 'pending' | 'queued' | 'running' | 'passed' | 'failed' | 'expired'

/** A branch policy as it applies to one PR. */
export interface Check {
  kind: CheckKind
  name: string
  required: boolean
  state: CheckState
  buildId: number | null
}

/** `waiting` is a stage that started but runs nothing yet, for an agent or an approval. */
export type StageState = 'pending' | 'waiting' | 'running' | 'passed' | 'failed' | 'skipped' | 'canceled'

/** The steps of a build in order: its stages, jobs or tasks, whichever it has more than one of. None while it is queued. */
export interface Run {
  stages: { name: string; state: StageState }[]
}

export type Tone = 'good' | 'pending' | 'running' | 'bad' | 'neutral'

/** What the status can say, in the order that a PR meets them. The user can hide each one. */
export const STATUSES = [
  { key: 'draft', label: 'Draft' },
  { key: 'noWorkItem', label: 'Needs a work item' },
  { key: 'needsApproval', label: 'Needs approval' },
  { key: 'changesRequested', label: 'Changes requested' },
  { key: 'openComments', label: 'Open comments' },
  { key: 'needsBuild', label: 'Needs a build' },
  { key: 'building', label: 'Build queued or running, with its step' },
  { key: 'buildFailed', label: 'Build failed' },
  { key: 'buildExpired', label: 'Build expired' },
  { key: 'otherCheck', label: 'Waiting for another check, or it failed' },
  { key: 'checksFailed', label: 'Several checks failed' },
  { key: 'conflicts', label: 'Merge conflicts' },
  { key: 'ready', label: 'Ready to merge, or auto-completing' },
] as const

export type StatusKey = (typeof STATUSES)[number]['key']

export interface Summary {
  key: StatusKey
  tone: Tone
  text: string
}

export const CHECK_TONE: Record<CheckState, Tone> = {
  pending: 'pending',
  queued: 'running',
  running: 'running',
  passed: 'good',
  failed: 'bad',
  expired: 'bad',
}

export const STAGE_TONE: Record<StageState, Tone> = {
  pending: 'neutral',
  waiting: 'pending',
  running: 'running',
  passed: 'good',
  failed: 'bad',
  skipped: 'neutral',
  canceled: 'neutral',
}

const reviewers = (count: number) => `${count} required ${count === 1 ? 'reviewer' : 'reviewers'}`

/** The required reviewers of a PR as one check, worded as the PR page words them. They are no branch policy, so the evaluations leave them out. */
export function withRequiredReviewers({ requiredReviewers }: PullRequest, checks: readonly Check[]): Check[] {
  if (requiredReviewers.length === 0) return [...checks]
  const missing = requiredReviewers.filter(({ vote }) => vote !== 'approved')
  const state: CheckState = requiredReviewers.some(({ vote }) => vote === 'rejected') ? 'failed' : missing.length === 0 ? 'passed' : 'pending'
  const name =
    missing.length === 0 ? `${reviewers(requiredReviewers.length)} approved` : missing.length === 1 ? `${missing[0]!.name} must approve` : `${reviewers(missing.length)} must approve`
  return [...checks, { kind: 'reviewers', name, required: true, state, buildId: null }]
}

export const byKind = (checks: readonly Check[]): Check[] =>
  checks.toSorted((a, b) => CHECK_KINDS.indexOf(a.kind) - CHECK_KINDS.indexOf(b.kind))

/** A build that is queued or runs, so it has stages to read. */
export const isBuilding = (check: Check) => check.buildId !== null && (check.state === 'queued' || check.state === 'running')

/** A build check that can change while nobody acts, because a build is about to start or runs. */
export const awaitsBuild = (check: Check) => check.kind === 'build' && (check.state === 'pending' || isBuilding(check))

const DONE: StageState[] = ['passed', 'failed', 'skipped', 'canceled']

export const isFinished = (run: Run) => run.stages.length > 0 && run.stages.every(({ state }) => DONE.includes(state))

export function requiredCounts(checks: readonly Check[]): RequiredChecks {
  const required = checks.filter((check) => check.required)
  const count = (state: CheckState) => required.filter((check) => check.state === state).length
  const [passed, failed] = [count('passed'), count('failed')]
  return { passed, failed, running: required.length - passed - failed }
}

/** Short, because it heads the card above the full names. */
const FAILED: Record<CheckKind, (check: Check) => Summary> = {
  workItems: () => ({ key: 'noWorkItem', tone: 'bad', text: 'No work item' }),
  reviewers: () => ({ key: 'changesRequested', tone: 'bad', text: 'Changes requested' }),
  comments: () => ({ key: 'openComments', tone: 'bad', text: 'Open comments' }),
  build: () => ({ key: 'buildFailed', tone: 'bad', text: 'Build failed' }),
  status: ({ name }) => ({ key: 'otherCheck', tone: 'bad', text: `${name} failed` }),
  other: ({ name }) => ({ key: 'otherCheck', tone: 'bad', text: name }),
}

function buildSummary(check: Check, run: Run | undefined): Summary {
  if (check.state === 'pending') return { key: 'needsBuild', tone: 'pending', text: 'Needs a build' }
  const building = (text: string): Summary => ({ key: 'building', tone: 'running', text })
  if (!run || run.stages.length === 0) return building(check.state === 'queued' ? 'Build queued' : `${check.name} running`)
  const stage = run.stages.find(({ state }) => state === 'running' || state === 'waiting' || state === 'pending')
  if (!stage) return building(`${check.name} running`)
  return building(stage.state === 'running' ? `${check.name} · ${stage.name}` : 'Waiting for an agent')
}

const WAITING: Record<CheckKind, (check: Check, run: Run | undefined) => Summary> = {
  workItems: () => ({ key: 'noWorkItem', tone: 'pending', text: 'Needs a work item' }),
  reviewers: () => ({ key: 'needsApproval', tone: 'pending', text: 'Needs approval' }),
  comments: () => ({ key: 'openComments', tone: 'pending', text: 'Open comments' }),
  build: buildSummary,
  status: (check) => ({ key: 'otherCheck', tone: 'pending', text: `Waiting for ${check.name}` }),
  other: (check) => ({ key: 'otherCheck', tone: 'pending', text: check.name }),
}

type Rule = (required: Check[], runs: ReadonlyMap<number, Run>, pr: PullRequest) => Summary | null

/** Worst first. The first rule that says something is the summary. */
const RULES: Rule[] = [
  // Azure DevOps cannot build or complete the merge until the conflicts are gone.
  (_, __, pr) => (pr.hasConflicts ? { key: 'conflicts', tone: 'bad', text: 'Merge conflicts' } : null),
  (required) => {
    const failed = required.filter((check) => check.state === 'failed')
    if (failed.length === 0) return null
    return failed.length === 1 ? FAILED[failed[0]!.kind](failed[0]!) : { key: 'checksFailed', tone: 'bad', text: `${failed.length} checks failed` }
  },
  (required) => (required.some((check) => check.state === 'expired') ? { key: 'buildExpired', tone: 'bad', text: 'Build expired' } : null),
  // A draft waits on its author. What failed still shows, because the author is who fixes it.
  (_, __, pr) => (pr.isDraft ? { key: 'draft', tone: 'neutral', text: 'Draft' } : null),
  (required, runs) => {
    const next = required.find((check) => check.state !== 'passed')
    return next ? WAITING[next.kind](next, next.buildId === null ? undefined : runs.get(next.buildId)) : null
  },
]

/** The one step that a PR waits on. `runs` holds the builds that are read, by build id. */
export function summarize(pr: PullRequest, checks: readonly Check[], runs: ReadonlyMap<number, Run>): Summary {
  const required = byKind(checks).filter((check) => check.required)
  for (const rule of RULES) {
    const summary = rule(required, runs, pr)
    if (summary) return summary
  }
  return { key: 'ready', tone: 'good', text: pr.autoComplete ? 'Auto-completing' : 'Ready to merge' }
}
