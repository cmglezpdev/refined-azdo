import { expect, test } from 'vitest'
import type { PullRequest } from '@/domain/model'
import { summarize } from '@/domain/prStatus'
import { toCheck, toRun } from './client'

const TYPES = {
  workItems: '40e92b44-2fe1-4dd6-b3d8-74a9c21d0c6e',
  minimumReviewers: 'fa4e907d-c16b-4a4c-9dfa-4906e5d171dd',
  requiredReviewers: 'fd2167ab-b0be-447a-8ec8-39368250530e',
  comments: 'c6a1889d-b943-4856-b76f-9e46bb6b0df2',
  build: '0609b952-1397-4640-95ec-e00a01b2c241',
  status: 'cbdc66da-9728-4af8-aada-9a5a32e4a226',
  mergeStrategy: 'fa4e907d-c16b-4a4c-9dfa-4906e5d171de',
}

type Raw = Parameters<typeof toCheck>[0]

const evaluation = (type: keyof typeof TYPES, status: Raw['status'], over: { settings?: object; context?: Raw['context']; isBlocking?: boolean; isEnabled?: boolean } = {}): Raw => ({
  status,
  configuration: {
    isEnabled: over.isEnabled ?? true,
    isBlocking: over.isBlocking ?? true,
    type: { id: TYPES[type], displayName: `Type ${type}` },
    settings: over.settings,
  },
  context: over.context,
})

test('each policy type gets its kind and the name the PR page shows', () => {
  const checks = [
    evaluation('workItems', 'approved'),
    evaluation('minimumReviewers', 'approved', { settings: { minimumApproverCount: 2 } }),
    evaluation('minimumReviewers', 'approved', { settings: { minimumApproverCount: 1 } }),
    evaluation('requiredReviewers', 'approved'),
    evaluation('comments', 'approved'),
    evaluation('build', 'approved', { settings: { displayName: 'PR gate' }, context: { buildId: 1, buildDefinitionName: 'ci-yaml' } }),
    evaluation('build', 'approved', { context: { buildId: 2, buildDefinitionName: 'ci-yaml' } }),
    evaluation('build', 'queued', { settings: { buildDefinitionId: 7 } }),
    evaluation('status', 'approved', { settings: { statusName: 'sonar' } }),
    evaluation('mergeStrategy', 'approved', { isBlocking: false }),
  ].map((raw) => toCheck(raw, new Map([[7, 'ci-web']])))
  expect(checks.map((check) => [check?.kind, check?.name, check?.required])).toEqual([
    ['workItems', 'Work items must be linked', true],
    ['reviewers', 'At least 2 reviewers must approve', true],
    ['reviewers', 'At least 1 reviewer must approve', true],
    ['reviewers', 'Type requiredReviewers', true],
    ['comments', 'Comments must be resolved', true],
    ['build', 'PR gate', true],
    ['build', 'ci-yaml', true],
    ['build', 'ci-web', true],
    ['status', 'sonar', true],
    ['other', 'Type mergeStrategy', false],
  ])
})

test('statuses become states, and people are never "running"', () => {
  const state = (raw: Raw) => toCheck(raw)?.state
  expect(state(evaluation('build', 'approved', { context: { buildId: 1 } }))).toBe('passed')
  expect(state(evaluation('build', 'rejected', { context: { buildId: 1 } }))).toBe('failed')
  expect(state(evaluation('comments', 'broken'))).toBe('failed')
  expect(state(evaluation('build', 'running', { context: { buildId: 1 } }))).toBe('running')
  expect(state(evaluation('build', 'queued', { context: { buildId: 1 } }))).toBe('queued')
  expect(state(evaluation('build', 'queued'))).toBe('pending')
  expect(toCheck(evaluation('build', 'queued', { context: { buildId: 0 } }))).toMatchObject({ state: 'pending', buildId: null })
  expect(state(evaluation('build', 'queued', { context: { buildId: 1, isExpired: true } }))).toBe('expired')
  expect(state(evaluation('minimumReviewers', 'queued'))).toBe('pending')
  expect(state(evaluation('comments', 'running'))).toBe('pending')
  expect(toCheck(evaluation('build', 'approved', { context: { buildId: 5 } }))?.buildId).toBe(5)
})

test('a policy that does not apply, or is off, is no check', () => {
  expect(toCheck(evaluation('build', 'notApplicable'))).toBeNull()
  expect(toCheck(evaluation('build', 'approved', { isEnabled: false }))).toBeNull()
})

test('the evaluations of a PR read as the step it waits on', () => {
  const checks = [
    evaluation('build', 'running', { context: { buildId: 9, buildDefinitionName: 'ci' } }),
    evaluation('comments', 'approved'),
    evaluation('workItems', 'approved'),
  ].flatMap((raw) => toCheck(raw) ?? [])
  const timeline = toRun({ records: [record('s1', null, 'Stage', 'Build', 'inProgress', { order: 1 }), record('j1', 's1', 'Job', 'Compile', 'inProgress'), record('s2', null, 'Stage', 'Deploy', 'pending', { order: 2 })] })
  expect(summarize({ autoComplete: false } as PullRequest, checks, new Map([[9, timeline]]))).toMatchObject({ tone: 'running', text: 'ci · Build' })
})

type RecordState = 'pending' | 'inProgress' | 'completed'

const record = (id: string, parentId: string | null, type: string, name: string, state: RecordState, over: { order?: number; result?: string } = {}) => ({
  id,
  parentId,
  type,
  name,
  state,
  ...over,
})

test('stages come in their order, with their results', () => {
  const run = toRun({
    records: [
      record('c', null, 'Stage', 'Deploy', 'pending', { order: 3 }),
      record('a', null, 'Stage', 'Build', 'completed', { order: 1, result: 'succeeded' }),
      record('b', null, 'Stage', 'Test', 'inProgress', { order: 2 }),
      record('bp', 'b', 'Phase', 'Test', 'inProgress'),
      record('bj', 'bp', 'Job', 'Unit tests', 'inProgress'),
      record('d', null, 'Stage', 'Lint', 'completed', { order: 4, result: 'skipped' }),
      record('e', null, 'Stage', 'Audit', 'completed', { order: 5, result: 'failed' }),
      record('f', null, 'Stage', 'Notify', 'completed', { order: 6, result: 'canceled' }),
      record('g', null, 'Stage', 'Docs', 'completed', { order: 7, result: 'succeededWithIssues' }),
    ],
  })
  expect(run.stages).toEqual([
    { name: 'Build', state: 'passed' },
    { name: 'Test', state: 'running' },
    { name: 'Deploy', state: 'pending' },
    { name: 'Lint', state: 'skipped' },
    { name: 'Audit', state: 'failed' },
    { name: 'Notify', state: 'canceled' },
    { name: 'Docs', state: 'passed' },
  ])
})

test('a stage that started but runs no job waits, for an agent or an approval', () => {
  const run = toRun({
    records: [
      record('a', null, 'Stage', 'Build', 'inProgress', { order: 1 }),
      record('ap', 'a', 'Phase', 'Build', 'inProgress'),
      record('aj', 'ap', 'Job', 'Compile', 'pending'),
      record('b', null, 'Stage', 'Deploy', 'inProgress', { order: 2 }),
      record('bc', 'b', 'Checkpoint', 'Checkpoint', 'inProgress'),
      record('bp', 'b', 'Phase', 'Deploy', 'pending'),
      record('bj', 'bp', 'Job', 'Ship', 'pending'),
    ],
  })
  expect(run.stages.map(({ state }) => state)).toEqual(['waiting', 'waiting'])
})

test('a pipeline without stages lists its jobs, and a build with no timeline has none yet', () => {
  const run = toRun({
    records: [
      record('p', null, 'Phase', 'Job', 'inProgress'),
      record('j2', 'p', 'Job', 'Test', 'pending', { order: 2 }),
      record('j1', 'p', 'Job', 'Build', 'inProgress', { order: 1 }),
      record('t', 'j1', 'Task', 'npm ci', 'inProgress'),
    ],
  })
  expect(run).toEqual({ stages: [{ name: 'Build', state: 'running' }, { name: 'Test', state: 'pending' }] })
  expect(toRun(null)).toEqual({ stages: [] })
})

test('a pipeline with one job lists its tasks, without the ones every job runs', () => {
  const run = toRun({
    records: [
      record('s', null, 'Stage', '__default', 'inProgress', { order: 1 }),
      record('p', 's', 'Phase', 'Agent job 1', 'inProgress', { order: 1 }),
      record('j', 'p', 'Job', 'Agent job 1', 'inProgress', { order: 1 }),
      record('t1', 'j', 'Task', 'Initialize job', 'completed', { order: 1, result: 'succeeded' }),
      record('t3', 'j', 'Task', 'DotNet Build', 'inProgress', { order: 3 }),
      record('t2', 'j', 'Task', 'DotNet Restore', 'completed', { order: 2, result: 'succeeded' }),
      record('t4', 'j', 'Task', 'Npm Build', 'pending', { order: 4 }),
      record('t5', 'j', 'Task', 'Post-job: Checkout Katana', 'pending', { order: 5 }),
      record('t6', 'j', 'Task', 'Finalize Job', 'pending', { order: 6 }),
      record('t7', 'j', 'Task', 'Report build status', 'pending', { order: 2147483647 }),
    ],
  })
  expect(run.stages).toEqual([
    { name: 'DotNet Restore', state: 'passed' },
    { name: 'DotNet Build', state: 'running' },
    { name: 'Npm Build', state: 'pending' },
  ])
})
