import type { Page } from '@playwright/test'
import { expect, LIVE, mockJson, mockPrList, saveSettings, test, type Captured } from './harness'

const LIST = `${LIVE.repo}/pullrequests?_a=active`

const TYPES = {
  workItems: '40e92b44-2fe1-4dd6-b3d8-74a9c21d0c6e',
  reviewers: 'fa4e907d-c16b-4a4c-9dfa-4906e5d171dd',
  comments: 'c6a1889d-b943-4856-b76f-9e46bb6b0df2',
  build: '0609b952-1397-4640-95ec-e00a01b2c241',
}

const evaluation = (type: keyof typeof TYPES, status: string, extra: { settings?: object; context?: object } = {}) => ({
  status,
  configuration: { isEnabled: true, isBlocking: true, type: { id: TYPES[type], displayName: type }, settings: extra.settings },
  context: extra.context,
})

/** Listed out of order, as nothing promises an order. */
const EVALUATIONS: Record<number, unknown[]> = {
  41: [
    evaluation('build', 'running', { context: { buildId: 501, buildDefinitionName: 'CI' } }),
    evaluation('comments', 'approved'),
    evaluation('workItems', 'approved'),
    evaluation('reviewers', 'approved', { settings: { minimumApproverCount: 2 } }),
  ],
  42: [evaluation('build', 'approved', { context: { buildId: 502, buildDefinitionName: 'CI' } }), evaluation('comments', 'rejected')],
  43: [evaluation('workItems', 'approved'), evaluation('reviewers', 'approved', { settings: { minimumApproverCount: 1 } })],
  44: [
    evaluation('reviewers', 'approved', { settings: { minimumApproverCount: 1 } }),
    evaluation('reviewers', 'approved', { settings: { minimumApproverCount: 1 } }),
    evaluation('build', 'queued', { settings: { buildDefinitionId: 9 } }),
  ],
}

const record = (id: string, parentId: string | null, type: string, name: string, state: string, extra: object = {}) => ({ id, parentId, type, name, state, ...extra })

const TIMELINE = {
  records: [
    record('deploy', null, 'Stage', 'Deploy', 'pending', { order: 3 }),
    record('build', null, 'Stage', 'Build', 'completed', { order: 1, result: 'succeeded' }),
    record('test', null, 'Stage', 'Test', 'inProgress', { order: 2 }),
    record('test-phase', 'test', 'Phase', 'Test', 'inProgress'),
    record('test-job', 'test-phase', 'Job', 'Unit tests', 'inProgress'),
  ],
}

const row = (page: Page, prId: number) => page.locator(`.repos-pr-list [role=row][href$="/pullrequest/${prId}"]`)
const status = (page: Page, prId: number) => row(page, prId).getByRole('button', { name: /^Status: / })

test('each row says which step it waits on, and the card lists every step and stage in order', async ({ context, page }) => {
  await mockPrList(context, { active: [{ id: 41, autoComplete: true }, { id: 42 }, { id: 43, autoComplete: true }] })
  const evaluations = await mockJson(context, /\/policy\/evaluations\?/, ({ url }: Captured) => {
    const artifact = decodeURIComponent(new URL(url).searchParams.get('artifactId')!)
    return { value: EVALUATIONS[Number(/(\d+)$/.exec(artifact)![1])] ?? [] }
  })
  const timelines = await mockJson(context, /\/build\/builds\/501\/timeline/, TIMELINE)
  await page.goto(LIST)

  await expect(status(page, 41)).toHaveAccessibleName('Status: CI · Test')
  await expect(status(page, 42)).toHaveAccessibleName('Status: Open comments')
  await expect(status(page, 43)).toHaveAccessibleName('Status: Auto-completing')
  expect(timelines.length).toBeGreaterThan(0)
  expect(evaluations.length).toBe(3)

  await status(page, 41).hover()
  const card = page.getByRole('dialog', { name: 'Status of pull request 41' })
  await expect(card).toBeVisible()
  await expect(status(page, 41)).toHaveAttribute('aria-expanded', 'true')
  await expect(card.locator('.azx-status-heading')).toHaveText('CI · Test')
  await expect(card.locator('.azx-status-steps > li > .azx-status-step')).toHaveText([
    'Work items must be linkedPassed',
    'At least 2 reviewers must approvePassed',
    'Comments must be resolvedPassed',
    'CIRunning',
  ])
  await expect(card.locator('.azx-status-stages > li')).toHaveText(['BuildPassed', 'TestRunning', 'DeployNot started'])
  await expect(card.getByRole('link', { name: 'CI' })).toHaveAttribute('href', `${LIVE.repo.replace('/_git/repo-demo-02', '')}/_build/results?buildId=501`)
  await expect(card).toContainText('Auto-complete is set')

  await page.mouse.move(400, 20)
  await expect(card).toBeHidden()
})

test('a status that the user hid shows no icon', async ({ context, page }) => {
  await saveSettings(context, { hiddenStatuses: ['openComments'] })
  await mockPrList(context, { active: [{ id: 41 }, { id: 42 }] })
  const evaluations = await mockJson(context, /\/policy\/evaluations\?/, ({ url }: Captured) => {
    const artifact = decodeURIComponent(new URL(url).searchParams.get('artifactId')!)
    return { value: EVALUATIONS[Number(/(\d+)$/.exec(artifact)![1])] ?? [] }
  })
  await mockJson(context, /\/build\/builds\/501\/timeline/, TIMELINE)
  await page.goto(LIST)

  await expect(status(page, 41)).toHaveAccessibleName('Status: CI · Test')
  await expect.poll(() => evaluations.some(({ url }) => decodeURIComponent(url).endsWith('/42&api-version=7.1-preview.1'))).toBe(true)
  await page.waitForTimeout(500)
  await expect(status(page, 42)).toHaveCount(0)
})

test('a build that never ran shows its pipeline, and a required reviewer who has not approved is a step', async ({ context, page }) => {
  await mockPrList(context, { active: [{ id: 44, required: [{ name: 'Dasley Tejeda', vote: 0 }, { name: 'Melissa Sales', vote: 10 }] }] })
  await mockJson(context, /\/policy\/evaluations\?/, { value: EVALUATIONS[44] })
  const definitions = await mockJson(context, /\/build\/definitions\?/, { value: [{ id: 9, name: 'ci-web' }] })
  await page.goto(LIST)

  await expect(status(page, 44)).toHaveAccessibleName('Status: Needs approval')
  expect(new URL(definitions[0]!.url).searchParams.get('definitionIds')).toBe('9')
  await status(page, 44).hover()
  await expect(page.getByRole('dialog', { name: 'Status of pull request 44' }).locator('.azx-status-steps > li > .azx-status-step')).toHaveText([
    'At least 1 reviewer must approvePassed',
    'Dasley Tejeda must approveWaiting',
    'ci-webWaiting',
  ])
})
