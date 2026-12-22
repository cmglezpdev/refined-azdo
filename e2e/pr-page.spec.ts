import type { BrowserContext, Page } from '@playwright/test'
import { expect, LIVE, mockJson, rawThread, saveSettings, signInAs, test, type Captured } from './harness'

const PR = `${LIVE.repo}/pullrequest/${LIVE.prId}`
const THREADS = /pullRequests\/6\/threads\?/
const filterOf = (page: Page) => page.locator('.repos-activity-filter-dropdown button')
const clipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText())

test('signed out: opens on the active comments, copies the target branch, and copies one comment', async ({ page }) => {
  await page.goto(PR)
  await expect(filterOf(page)).toHaveText('Active comments (18)')
  await expect(page.locator('#__bolt-active_comments')).toHaveCount(0)
  await expect(page.locator('html')).not.toHaveClass(/azx-filtering/)
  expect(await page.locator('.repos-pr-details-page').evaluate((element) => element.scrollTop)).toBe(0)

  await page.getByRole('button', { name: 'Copy target branch' }).click()
  await expect(page.getByText('Copied to clipboard!')).toBeVisible()
  expect(await clipboard(page)).toBe('main')

  // Thread 22 is the second newest. Its native link names the id that the prompt must carry.
  const thread = page.locator('.activity-feed-list .repos-discussion-thread').nth(1)
  await thread.scrollIntoViewIfNeeded()
  await thread.getByRole('button', { name: 'Copy link' }).click()
  await expect.poll(() => clipboard(page)).toContain('discussionId=')
  const id = /discussionId=(\d+)/.exec(await clipboard(page))![1]
  expect(id).toBe('22')
  await thread.getByRole('button', { name: 'Copy prompt' }).click()
  await expect(page.getByText('Prompt copied!')).toBeVisible()
  const prompt = await clipboard(page)
  expect(prompt).toContain('Resolve this review comment.')
  expect(prompt).toContain(`Author: copilot\nLink: ${PR}?discussionId=22\n\n👀 Got it!`)

  // A replied thread has one button, and it names the thread, not the reply.
  const replied = page.locator('.activity-feed-list .repos-discussion-thread').last()
  await replied.scrollIntoViewIfNeeded()
  await replied.getByRole('button', { name: 'Copy prompt' }).click()
  await expect.poll(() => clipboard(page)).toContain('discussionId=6\n')
  expect((await clipboard(page)).match(/Reply from System Administrator:/g)).toHaveLength(2)

  // The user's own choice of filter stays, also after another tab.
  await filterOf(page).scrollIntoViewIfNeeded()
  await page.waitForTimeout(500)
  await filterOf(page).click()
  await page.locator('#__bolt-all_comments').click()
  await expect(filterOf(page)).toHaveText('All comments (18)')
  await page.locator('#__bolt-tab-commits').click()
  await expect(filterOf(page)).toHaveCount(0)
  await page.locator('#__bolt-tab-overview').click()
  await page.waitForTimeout(1500)
  await expect(filterOf(page)).toHaveText('All comments (18)')
})

test('a link to one comment keeps the filter that shows it', async ({ page }) => {
  await page.goto(`${PR}?discussionId=10`)
  await expect(page.getByRole('button', { name: 'Copy prompt' }).nth(1)).toBeVisible()
  await page.waitForTimeout(1500)
  await expect(filterOf(page)).toHaveText(/^Show everything/)
})

test('a summary that auto-close is about to close does not count as an open comment', async ({ context, page }) => {
  await signInAs(context, LIVE.authorId)
  const summary = rawThread('Cursor', 'Cursor Bugbot has reviewed your changes and found no issues.')
  await mockJson(context, /pullRequests\/6\/threads/, { value: [summary] })
  await page.goto(PR)
  await expect(page.getByText('Closed 1 Cursor summary on !6')).toBeVisible()
  await page.waitForTimeout(1000)
  await expect(filterOf(page)).toHaveText(/^Show everything/)
})

const POLICIES = /policy\/evaluations/
const policy = (status: string, buildId: number, displayName: string) => ({
  status,
  configuration: { isEnabled: true, type: { id: '0609b952-1397-4640-95ec-e00a01b2c241', displayName: 'Build' }, settings: { displayName } },
  context: { buildId, buildDefinitionName: 'ci' },
})

test('the prompt menu copies the failing builds and the open comments', async ({ context, page }) => {
  await signInAs(context, 'me', 'Me')
  await mockJson(context, THREADS, {
    value: [
      rawThread('Cursor', '### Row is lost\n\n<!-- id -->\n\n[Fix in Cursor](https://cursor.com/open)', {
        id: 71,
        threadContext: { filePath: '/index.html', rightFileStart: { line: 12 } },
      }),
      rawThread('Cursor', 'Cursor Bugbot has reviewed your changes and found 1 potential issue.', { id: 72 }),
      rawThread('me', 'Wait for the core PR', { id: 73 }),
      rawThread('Ana', 'Old', { id: 74, status: 'fixed' }),
    ],
  })
  const evaluations = await mockJson(context, POLICIES, {
    value: [policy('rejected', 501, 'CI'), policy('rejected', 502, 'Deploy check'), policy('approved', 503, 'Lint')],
  })
  await mockJson(context, /builds\/501\/timeline/, {
    records: [
      { type: 'Job', name: 'Build', result: 'failed' },
      { type: 'Task', name: 'Test', result: 'failed', log: { id: 9 }, issues: [{ type: 'error', message: '2 tests failed' }, { type: 'warning', message: 'slow' }] },
      { type: 'Task', name: 'Pack', result: 'failed', log: { id: 10 }, issues: [] },
    ],
  })
  await context.route(/builds\/501\/logs\/10\?/, (route) =>
    route.fulfill({ contentType: 'text/plain', body: '2026-12-14T15:53:42.9640755Z \u001b[31mpack broke\u001b[0m\r\n' }),
  )
  await context.route(/builds\/502\/timeline/, (route) => route.fulfill({ status: 204 }))
  await mockJson(context, /builds\/502\?/, { validationResults: [{ result: 'error', message: 'The pipeline is not valid.' }] })
  await page.goto(PR)

  const open = page.getByRole('button', { name: 'Copy prompt' }).first()
  await expect(open).toBeVisible()
  expect(evaluations).toHaveLength(0)
  await open.click()
  await page.getByRole('menuitem', { name: 'Resolve the active comments' }).click()
  await expect(page.getByText('Prompt copied!')).toBeVisible()
  const comments = await clipboard(page)
  expect(comments).toContain(`### Comment 1\nFile: /index.html, line 12\nAuthor: Cursor\nLink: ${PR}?discussionId=71\n\n### Row is lost\n\nJudge each`)
  expect(comments).not.toContain('Comment 2')

  await open.click()
  const failing = page.getByRole('menuitem', { name: 'Fix the failing build' })
  await expect(failing).toHaveAttribute('aria-disabled', 'false')
  await failing.click()
  await expect.poll(() => clipboard(page)).toContain('The build for this pull request is failing')
  const failures = await clipboard(page)
  expect(failures).toContain(`### CI\n${LIVE.repo.replace('/_git/repo-demo-02', '')}/_build/results?buildId=501\n\n\`\`\`\nTest:\n2 tests failed\nPack:\npack broke\n\`\`\``)
  expect(failures).toContain('### Deploy check')
  expect(failures).toContain('The pipeline is not valid.')
  expect(failures).not.toContain('Lint')
})

const CONFLICTS = /pullRequests\/6\/conflicts/

test('the prompt menu copies the files in conflict and what each branch did to them', async ({ context, page }) => {
  await signInAs(context, 'me', 'Me')
  const calls = await mockJson(context, CONFLICTS, {
    value: [
      { conflictId: 1, conflictType: 'editDelete', conflictPath: '/app.js' },
      { conflictId: 2, conflictType: 'rename1to2', conflictPath: '/src/old name.ts' },
      { conflictId: 3, conflictType: 'directoryChild', conflictPath: '/lib/a.ts' },
    ],
  })
  await page.goto(PR)
  const open = page.getByRole('button', { name: 'Copy prompt' }).first()
  await expect(open).toBeVisible()
  expect(calls).toHaveLength(0)
  await open.click()
  await page.getByRole('menuitem', { name: 'Resolve the merge conflicts' }).click()
  await expect(page.getByText('Prompt copied!')).toBeVisible()
  const source = 'workitem-5-create-beautiful-webpage'
  expect(await clipboard(page)).toContain(
    `${PR}\nBranch: ${source} into main\n\nConflicts:\n- /app.js: edited on ${source}, deleted on main\n- /src/old name.ts: renamed on ${source}, renamed on main\n- /lib/a.ts: in conflict between ${source} and main\n\nMerge the latest main into ${source}.`,
  )
})

test('the prompt menu says why an entry has nothing to do', async ({ context, page }) => {
  await signInAs(context, LIVE.authorId)
  await mockJson(context, THREADS, { value: [rawThread('Ana', 'Old', { status: 'fixed' })] })
  await mockJson(context, POLICIES, { value: [policy('approved', 503, 'Lint')] })
  await mockJson(context, CONFLICTS, { value: [] })
  await page.goto(PR)
  await page.getByRole('button', { name: 'Copy prompt' }).first().click()
  const failing = page.getByRole('menuitem', { name: 'Fix the failing build' })
  await expect(failing).toContainText('No failing build')
  await expect(failing).toHaveAttribute('aria-disabled', 'true')
  await expect(page.getByRole('menuitem', { name: 'Resolve the active comments' })).toContainText('No active comments')
  await expect(page.getByRole('menuitem', { name: 'Resolve the merge conflicts' })).toContainText('No conflicts')
  await expect(filterOf(page)).toHaveText(/^Show everything/)
})

test('anyone can copy a prompt to review the pull request', async ({ context, page }) => {
  await signInAs(context, 'me', 'Me')
  await page.goto(PR)
  await page.getByRole('button', { name: 'Copy prompt' }).first().click()
  const review = page.getByRole('menuitem', { name: 'Review this pull request' })
  await expect(review).toHaveAttribute('aria-disabled', 'false')
  await review.click()
  await expect.poll(() => clipboard(page)).toContain(`Review pull request ${LIVE.prId}: `)
  expect(await clipboard(page)).toContain(`${PR}\nBranch: workitem-5-create-beautiful-webpage into main\n\n1. Learn what was asked.`)
})

interface StackedPr {
  id: number
  title: string
  source: string
  target: string
  commits: string[]
  isDraft?: boolean
  /** Reviewer votes, such as 10 for an approval. */
  votes?: number[]
  /** Statuses of the required checks. */
  checks?: string[]
}

/** Answers the active PRs and their commit lists. `commits` is newest first, and its first entry is the branch head. */
async function mockStack(context: BrowserContext, prs: StackedPr[]) {
  await mockJson(context, /pullrequests\?searchCriteria/, {
    value: prs.map((pr) => ({
      pullRequestId: pr.id,
      title: pr.title,
      status: 'active',
      isDraft: pr.isDraft ?? false,
      reviewers: (pr.votes ?? []).map((vote) => ({ vote })),
      createdBy: { id: LIVE.authorId, displayName: 'copilot' },
      sourceRefName: `refs/heads/${pr.source}`,
      targetRefName: `refs/heads/${pr.target}`,
      lastMergeSourceCommit: { commitId: pr.commits[0] },
      lastMergeTargetCommit: { commitId: 'base' },
      repository: { id: 'repo', project: { id: 'project' } },
    })),
  })
  await mockJson(context, /\/commits\?/, ({ url }: Captured) => {
    const query = new URL(url).searchParams
    const pr = prs.find(({ commits }) => commits[0] === query.get('searchCriteria.compareVersion.version'))!
    const own = query.has('searchCriteria.historyMode') ? pr.commits.filter((commit) => commit.startsWith(pr.source)) : pr.commits
    return { value: own.map((commitId) => ({ commitId, comment: commitId, author: { name: 'x', date: '2026-12-11T10:00:00Z' } })) }
  })
  await mockJson(context, POLICIES, ({ url }: Captured) => {
    const id = Number(/CodeReviewId\/[^/]+\/(\d+)/.exec(decodeURIComponent(url))![1])
    const checks = prs.find((pr) => pr.id === id)?.checks ?? []
    return { value: checks.map((status) => ({ status, configuration: { isEnabled: true, isBlocking: true, type: { displayName: 'Build' } } })) }
  })
}

test('the stack bar says which PRs to merge first and how each stands, and which PRs build on this one, on every tab', async ({
  context,
  page,
}) => {
  await mockStack(context, [
    { id: 5, title: 'Core service for webhooks', source: 'core', target: 'main', commits: ['core3', 'core2', 'core1'], votes: [10, 0], checks: ['approved', 'rejected'] },
    { id: 6, title: 'Copilot Generated PR for work item #5', source: 'mine', target: 'base', commits: ['mine2', 'mine1', 'core1'] },
    { id: 7, title: 'Base branch', source: 'base', target: 'main', commits: ['base1'], isDraft: true, checks: ['approved'] },
    { id: 8, title: 'Docs on top', source: 'docs', target: 'main', commits: ['docs1', 'mine2', 'mine1', 'core1'] },
    { id: 9, title: 'Not related', source: 'other', target: 'main', commits: ['other1'] },
  ])
  await page.goto(PR)
  const bar = page.getByRole('region', { name: 'Merge order' })
  const first = bar.getByRole('listitem')
  const expected = [
    /^!5 Core service for webhooks.*copilot.*1 approval.*1 of 2 required checks failed$/,
    /^!7 Base branch.*copilot.*Draft.*No approvals yet.*Required checks passed$/,
  ]
  await expect(bar).toContainText('Merge these first, in this order')
  await expect(first).toHaveText(expected)
  await expect(first.first().getByRole('link')).toHaveAttribute('href', `${LIVE.repo}/pullrequest/5`)
  await expect(bar).toContainText('!8 Docs on top builds on this PR. Merge this one first.')
  await expect(bar).not.toContainText('Not related')
  await page.locator('#__bolt-tab-commits').click()
  await expect(page).toHaveURL(/_a=commits/)
  await expect(first).toHaveText(expected)
})

test('a PR that stands alone has no stack bar', async ({ context, page }) => {
  await mockStack(context, [
    { id: 6, title: 'Mine', source: 'mine', target: 'main', commits: ['mine1'] },
    { id: 9, title: 'Not related', source: 'other', target: 'main', commits: ['other1'] },
  ])
  await page.goto(PR)
  await expect(page.getByRole('button', { name: 'Copy target branch' })).toBeVisible()
  await page.waitForTimeout(1500)
  await expect(page.getByRole('region', { name: 'Merge order' })).toHaveCount(0)
})

test('works after a click in the PR list, and offers each comment prompt when there are several', async ({ context, page }) => {
  const preset = (id: string, label: string) => ({ id, label, kind: 'one-comment' as const, template: `${label}: {{sourceBranch}}\n{{comment}}` })
  await saveSettings(context, { prompts: [preset('a', 'Fix it'), preset('b', 'Explain it')] })
  await page.goto(`${LIVE.repo}/pullrequests?_a=active`)
  let loads = 0
  page.on('load', () => loads++)
  await page.locator('a[href*="/pullrequest/6"]').first().click()
  await expect(filterOf(page)).toHaveText('Active comments (18)')
  expect(loads).toBe(0)

  const thread = page.locator('.activity-feed-list .repos-discussion-thread').first()
  await thread.scrollIntoViewIfNeeded()
  await thread.getByRole('button', { name: 'Copy prompt' }).click()
  await expect(page.getByRole('menuitem', { name: 'Fix it' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Prompt copied!')).toBeVisible()
  expect(await clipboard(page)).toContain('Explain it: workitem-5-create-beautiful-webpage\nAuthor: copilot')
  // No preset is about the whole pull request, so the header has no prompt menu.
  await expect(page.locator('.repos-pr-header').getByRole('button', { name: 'Copy prompt' })).toHaveCount(0)
})
