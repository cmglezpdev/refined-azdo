import type { BrowserContext, Page } from '@playwright/test'
import { expect, LIVE, rawThread, saveSettings, signInAs, test, type Captured } from './harness'

const PR = `${LIVE.repo}/pullrequest/${LIVE.prId}`
const REVIEWED = 'Cursor Bugbot has reviewed your changes using high effort and found 1 potential issue.'
const FINDING = '### Filter drops the last row\n\n**High Severity**\n\nReviewed by Cursor Bugbot'

type RawThread = ReturnType<typeof rawThread>

/** A small Azure DevOps: keeps the threads of each PR, and applies and records every write. */
async function serveThreads(context: BrowserContext, threads: Record<number, RawThread[]>, refuse = false): Promise<Captured[]> {
  const writes: Captured[] = []
  await context.route(/pullRequests\/\d+\/threads/, async (route) => {
    const request = route.request()
    const [, prId, threadId] = /pullRequests\/(\d+)\/threads(?:\/(\d+))?/.exec(request.url())!
    const ofPr = threads[Number(prId)] ?? []
    if (request.method() === 'GET') return route.fulfill({ json: { value: ofPr } })
    writes.push({ method: request.method(), url: request.url(), body: request.postDataJSON() as unknown })
    if (refuse) return route.fulfill({ status: 403, json: { message: 'TF401027: You need the permission' } })
    const thread = ofPr.find(({ id }) => id === Number(threadId))!
    Object.assign(thread, request.postDataJSON())
    await route.fulfill({ json: thread })
  })
  return writes
}

const write = (prId: number, threadId: number, status: string) => ({
  method: 'PATCH',
  url: expect.stringContaining(`/_apis/git/repositories/repo-demo-02/pullRequests/${prId}/threads/${threadId}?api-version=7.1`),
  body: { status },
})

const ready = (page: Page) => expect(page.getByRole('button', { name: 'Copy target branch' })).toBeVisible()
const SETTLE_MS = 2500

const mixedThreads = () => [
  rawThread('Cursor', REVIEWED, { id: 101 }),
  rawThread('Cursor', FINDING, { id: 102, threadContext: { filePath: '/a.ts', rightFileStart: { line: 3 } } }),
  rawThread('Cursor', FINDING, { id: 103 }),
  rawThread('Ana', REVIEWED, { id: 104 }),
  rawThread('Cursor', REVIEWED, { id: 105, status: 'closed' }),
]

test('closes only the bot summary, once, and never again after Undo', async ({ context, page }) => {
  await signInAs(context, LIVE.authorId)
  const threads = mixedThreads()
  const writes = await serveThreads(context, { 6: threads })
  await page.goto(PR)
  await expect(page.getByText('Closed 1 Cursor summary on !6')).toBeVisible()
  expect(writes).toEqual([write(6, 101, 'closed')])

  await page.getByRole('button', { name: 'Undo' }).click()
  await expect.poll(() => writes.length).toBe(2)
  expect(writes[1]).toEqual(write(6, 101, 'active'))
  expect(threads[0]!.status).toBe('active')
  await page.waitForTimeout(SETTLE_MS)
  expect(writes).toHaveLength(2)

  await page.reload()
  await ready(page)
  await page.waitForTimeout(SETTLE_MS)
  expect(writes).toHaveLength(2)
  await expect(page.getByText(/^Closed/)).toHaveCount(0)

  // A new summary on the same PR still closes.
  threads.push(rawThread('Cursor', REVIEWED, { id: 106 }))
  await page.reload()
  await expect(page.getByText('Closed 1 Cursor summary on !6')).toBeVisible()
  expect(writes.slice(2)).toEqual([write(6, 106, 'closed')])
})

test('writes nothing when signed out, and nothing on the PR of somebody else', async ({ context, page }) => {
  const writes = await serveThreads(context, { 6: mixedThreads() })
  await page.goto(PR)
  await ready(page)
  await page.waitForTimeout(SETTLE_MS)
  expect(writes).toEqual([])

  await signInAs(context, 'somebody-else')
  await page.reload()
  await ready(page)
  await page.waitForTimeout(SETTLE_MS)
  expect(writes).toEqual([])
})

test('follows the scope in the settings: every PR I open, or none', async ({ context, page }) => {
  await signInAs(context, 'somebody-else')
  const writes = await serveThreads(context, { 6: mixedThreads() })
  await saveSettings(context, { autoCloseBotSummaries: 'all' })
  await page.goto(PR)
  await expect(page.getByText('Closed 1 Cursor summary on !6')).toBeVisible()
  expect(writes).toEqual([write(6, 101, 'closed')])

  const later = await serveThreads(context, { 6: [rawThread('Cursor', REVIEWED, { id: 107 })] })
  await saveSettings(context, { autoCloseBotSummaries: 'off' })
  await page.reload()
  await ready(page)
  await page.waitForTimeout(SETTLE_MS)
  expect(later).toEqual([])
})

test('writes nothing on a PR that is no longer active', async ({ context, page }) => {
  await signInAs(context, LIVE.authorId)
  const writes = await serveThreads(context, { 6: mixedThreads() })
  let reads = 0
  // Completed between the page's first read and the write.
  await context.route(/pullRequests\/6\?/, async (route) => {
    const json = (await (await route.fetch()).json()) as Record<string, unknown>
    await route.fulfill({ json: reads++ === 0 ? json : { ...json, status: 'completed' } })
  })
  await page.goto(PR)
  await ready(page)
  await expect.poll(() => reads).toBe(2)
  await page.waitForTimeout(SETTLE_MS)
  expect(writes).toEqual([])
})

test('does not repeat a write that Azure DevOps refused', async ({ context, page }) => {
  await signInAs(context, LIVE.authorId)
  const writes = await serveThreads(context, { 6: mixedThreads() }, true)
  await page.goto(PR)
  await expect.poll(() => writes.length).toBe(1)
  await page.waitForTimeout(SETTLE_MS)
  expect(writes).toEqual([write(6, 101, 'closed')])
  await expect(page.getByText(/^Closed/)).toHaveCount(0)
})

test('on the PR list, closes the summaries on the PRs that the user created', async ({ context, page }) => {
  await signInAs(context, LIVE.authorId)
  const writes = await serveThreads(context, {
    6: mixedThreads(),
    7: [rawThread('Cursor', '### PR Summary\n\nAdds a page.', { id: 201 })],
    8: [rawThread('Cursor', REVIEWED, { id: 301 })],
  })
  await context.route(/pullrequests\?searchCriteria/, async (route) => {
    const body = (await (await route.fetch()).json()) as { value: { pullRequestId: number; createdBy: { id: string } }[] }
    for (const pr of body.value) if (pr.pullRequestId === 8) pr.createdBy.id = 'somebody-else'
    await route.fulfill({ json: body })
  })
  await page.goto(`${LIVE.repo}/pullrequests?_a=active`)
  await expect(page.getByText('Closed 2 Cursor summaries on 2 pull requests')).toBeVisible()
  expect(writes).toHaveLength(2)
  expect(writes).toEqual(expect.arrayContaining([write(6, 101, 'closed'), write(7, 201, 'closed')]))
})
