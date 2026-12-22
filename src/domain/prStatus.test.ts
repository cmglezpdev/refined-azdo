import { expect, test } from 'vitest'
import type { PullRequest, RequiredReviewer } from './model'
import { requiredCounts, summarize, withRequiredReviewers, type Check, type CheckKind, type CheckState, type Run, type Summary } from './prStatus'

const NAMES: Record<CheckKind, string> = {
  workItems: 'Work items must be linked',
  reviewers: 'At least 2 reviewers must approve',
  comments: 'Comments must be resolved',
  build: 'CI',
  status: 'SonarCloud',
  other: 'Require a merge strategy',
}

const check = (kind: CheckKind, state: CheckState, over: Partial<Check> = {}): Check => ({
  kind,
  name: NAMES[kind],
  required: true,
  state,
  buildId: kind === 'build' && state !== 'pending' ? 7 : null,
  ...over,
})

const pr = (autoComplete = false) => ({ autoComplete }) as PullRequest
const run = (...stages: [string, Run['stages'][number]['state']][]): Run => ({ stages: stages.map(([name, state]) => ({ name, state })) })

const CASES: [string, Check[], Run | undefined, Omit<Summary, 'key'>][] = [
  ['every step passed', [check('reviewers', 'passed'), check('build', 'passed')], undefined, { tone: 'good', text: 'Ready to merge' }],
  ['no policies', [], undefined, { tone: 'good', text: 'Ready to merge' }],
  ['one failed check says what failed', [check('comments', 'failed'), check('workItems', 'pending')], undefined, { tone: 'bad', text: 'Open comments' }],
  ['a failed build says it failed', [check('build', 'failed')], undefined, { tone: 'bad', text: 'Build failed' }],
  ['two failed checks are counted', [check('build', 'failed'), check('comments', 'failed')], undefined, { tone: 'bad', text: '2 checks failed' }],
  ['a failure wins over an expired build', [check('build', 'expired'), check('comments', 'failed')], undefined, { tone: 'bad', text: 'Open comments' }],
  ['an expired build wins over waiting steps', [check('workItems', 'pending'), check('build', 'expired')], undefined, { tone: 'bad', text: 'Build expired' }],
  ['work items come before reviewers', [check('reviewers', 'pending'), check('workItems', 'pending')], undefined, { tone: 'pending', text: 'Needs a work item' }],
  ['reviewers come before comments', [check('comments', 'pending'), check('reviewers', 'pending')], undefined, { tone: 'pending', text: 'Needs approval' }],
  ['comments come before the build', [check('build', 'running'), check('comments', 'pending')], undefined, { tone: 'pending', text: 'Open comments' }],
  ['an optional check is not waited on', [check('build', 'failed', { required: false }), check('reviewers', 'passed')], undefined, { tone: 'good', text: 'Ready to merge' }],
  ['a build with no build yet', [check('build', 'pending')], undefined, { tone: 'pending', text: 'Needs a build' }],
  ['a queued build', [check('build', 'queued')], run(), { tone: 'running', text: 'Build queued' }],
  ['a queued build before its stages are read', [check('build', 'queued')], undefined, { tone: 'running', text: 'Build queued' }],
  ['a build names its running stage', [check('build', 'running')], run(['Build', 'passed'], ['Test', 'running'], ['Deploy', 'pending']), { tone: 'running', text: 'CI · Test' }],
  ['a build that waits for an agent', [check('build', 'running')], run(['Build', 'waiting'], ['Test', 'pending']), { tone: 'running', text: 'Waiting for an agent' }],
  ['a build between stages', [check('build', 'running')], run(['Build', 'passed'], ['Test', 'pending']), { tone: 'running', text: 'Waiting for an agent' }],
  ['a status check', [check('status', 'pending')], undefined, { tone: 'pending', text: 'Waiting for SonarCloud' }],
]

test.each(CASES)('%s', (_, checks, stages, expected) => {
  expect(summarize(pr(), checks, new Map(stages ? [[7, stages]] : []))).toMatchObject(expected)
})

test('each summary names the status that the user can hide', () => {
  const key = (checks: Check[], runs = new Map<number, Run>()) => summarize(pr(), checks, runs).key
  expect(key([check('workItems', 'failed')])).toBe('noWorkItem')
  expect(key([check('workItems', 'pending')])).toBe('noWorkItem')
  expect(key([check('reviewers', 'pending')])).toBe('needsApproval')
  expect(key([check('reviewers', 'failed')])).toBe('changesRequested')
  expect(key([check('comments', 'failed')])).toBe('openComments')
  expect(key([check('build', 'pending')])).toBe('needsBuild')
  expect(key([check('build', 'running')], new Map([[7, run(['Test', 'waiting'])]]))).toBe('building')
  expect(key([check('build', 'failed')])).toBe('buildFailed')
  expect(key([check('build', 'expired')])).toBe('buildExpired')
  expect(key([check('status', 'pending')])).toBe('otherCheck')
  expect(key([check('build', 'failed'), check('comments', 'failed')])).toBe('checksFailed')
  expect(key([])).toBe('ready')
})

test('a PR set to auto-complete says so once nothing is left', () => {
  expect(summarize(pr(true), [check('build', 'passed')], new Map())).toMatchObject({ tone: 'good', text: 'Auto-completing' })
  expect(summarize(pr(true), [check('reviewers', 'pending')], new Map())).toMatchObject({ tone: 'pending', text: 'Needs approval' })
})

test('the required counts treat every step that is not done as running', () => {
  const checks = [
    check('reviewers', 'passed'),
    check('comments', 'failed'),
    check('workItems', 'pending'),
    check('build', 'expired'),
    check('status', 'failed', { required: false }),
  ]
  expect(requiredCounts(checks)).toEqual({ passed: 1, failed: 1, running: 2 })
})

test('reviewers marked required on the PR read as one step, worded as the PR page words them', () => {
  const policy = check('reviewers', 'passed', { name: 'At least 1 reviewer must approve' })
  const step = (...requiredReviewers: [string, RequiredReviewer['vote']][]) =>
    withRequiredReviewers({ requiredReviewers: requiredReviewers.map(([name, vote]) => ({ name, vote })) } as PullRequest, [policy]).slice(1)
  expect(step()).toEqual([])
  expect(step(['Dasley Tejeda', 'none'], ['Melissa Sales', 'approved'])).toMatchObject([{ kind: 'reviewers', name: 'Dasley Tejeda must approve', state: 'pending', required: true }])
  expect(step(['Dasley Tejeda', 'none'], ['Carlos Gonzalez', 'none'])).toMatchObject([{ name: '2 required reviewers must approve', state: 'pending' }])
  expect(step(['Debora Oliva', 'approved'], ['Javier Lima', 'approved'])).toMatchObject([{ name: '2 required reviewers approved', state: 'passed' }])
  expect(step(['Debora Oliva', 'rejected'])).toMatchObject([{ state: 'failed' }])
})

test('a required reviewer who has not approved keeps the PR from being ready', () => {
  const checks = withRequiredReviewers({ autoComplete: false, requiredReviewers: [{ name: 'Dasley Tejeda', vote: 'none' }] } as unknown as PullRequest, [check('reviewers', 'passed')])
  expect(summarize(pr(), checks, new Map())).toMatchObject({ key: 'needsApproval', text: 'Needs approval' })
})

test('merge conflicts block the merge before anything else', () => {
  const conflicted = { autoComplete: true, isDraft: true, hasConflicts: true } as PullRequest
  expect(summarize(conflicted, [check('build', 'passed')], new Map())).toEqual({ key: 'conflicts', tone: 'bad', text: 'Merge conflicts' })
  expect(summarize(conflicted, [check('build', 'failed')], new Map())).toMatchObject({ key: 'conflicts' })
})

test('a draft waits on its author, but still shows what failed', () => {
  const draft = { autoComplete: false, isDraft: true, hasConflicts: false } as PullRequest
  expect(summarize(draft, [check('build', 'passed')], new Map())).toEqual({ key: 'draft', tone: 'neutral', text: 'Draft' })
  expect(summarize(draft, [check('reviewers', 'pending')], new Map())).toMatchObject({ key: 'draft' })
  expect(summarize(draft, [check('build', 'failed')], new Map())).toMatchObject({ key: 'buildFailed' })
  expect(summarize(draft, [check('build', 'expired')], new Map())).toMatchObject({ key: 'buildExpired' })
})
