/**
 * Takes the Chrome Web Store images into `store/images`: screenshots of the built extension on live public Azure DevOps
 * pages, and the promo tiles. `pnpm store-images` builds the extension and takes them all. `pnpm store-images pr-list
 * blame` retakes only those. What needs a signed-in user comes from the mocks of the browser tests, with made-up people
 * and work.
 */
import { mkdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type BrowserContext, type Page } from '@playwright/test'
import {
  launchExtension,
  LIST_USER,
  LIVE,
  mockFeed,
  mockJson,
  mockPrList,
  mockWorkItems,
  rawListedPr,
  rawThread,
  saveSettings,
  type Captured,
  type ListedPr,
} from '../e2e/harness.ts'
import { ATTR, CODE_EDITOR, FILE_VIEW } from '../src/bridge/protocol.ts'

const OUT = new URL('./images/', import.meta.url).pathname
const SCREEN = { width: 1280, height: 800 }
const HUE = 'https://dev.azure.com/consultations/hue_out_there/_git/hue_out_there'

/** The anonymous visitor's Sign in button and avatar, which a stranger should not read as part of the extension. */
const TIDY = '.me-control-div.sign-in { visibility: hidden !important; }'

interface Shot {
  name: string
  /** Sets the scene in a fresh browser at the screenshot's size. The page is screenshotted after it returns. */
  take(context: BrowserContext, page: Page): Promise<void>
}

const POLICY = {
  workItems: '40e92b44-2fe1-4dd6-b3d8-74a9c21d0c6e',
  reviewers: 'fa4e907d-c16b-4a4c-9dfa-4906e5d171dd',
  comments: 'c6a1889d-b943-4856-b76f-9e46bb6b0df2',
  build: '0609b952-1397-4640-95ec-e00a01b2c241',
}

const evaluation = (type: keyof typeof POLICY, status: string, extra: { settings?: object; context?: object } = {}) => ({
  status,
  configuration: { isEnabled: true, isBlocking: true, type: { id: POLICY[type], displayName: type }, settings: extra.settings },
  context: extra.context,
})

const build = (id: number, status: string) => evaluation('build', status, { context: { buildId: id, buildDefinitionName: 'ci-web' } })
const approvals = (count: number) => evaluation('reviewers', 'approved', { settings: { minimumApproverCount: count } })

const onFile = (author: string, filePath: string, line: number, text: string) =>
  rawThread(author, text, { threadContext: { filePath, rightFileStart: { line } } })

/** A branch for the stack: its commits newest first, and the part of them on its own line. Merged-in branches are not on it. */
interface Branch {
  author: string
  all?: string[]
  firstParent?: string[]
}

/** Answers the commit queries that build the stack, for these branches. */
const mockCommits = (context: BrowserContext, branches: Branch[]) =>
  mockJson(context, /\/repositories\/[^/]+\/commits\?/, ({ url }: Captured) => {
    const query = new URL(url).searchParams
    const branch = branches.find(({ all }) => all?.[0] === query.get('searchCriteria.compareVersion.version'))
    const commits = (query.get('searchCriteria.historyMode') === 'firstParent' ? branch?.firstParent : branch?.all) ?? []
    return { value: commits.map((commitId) => ({ commitId, comment: commitId, author: { name: branch!.author, date: '2026-12-11T10:00:00Z' } })) }
  })

type ListRow = ListedPr & Branch & { checks: unknown[] }

const LIST_ROWS: ListRow[] = [
  {
    id: 409,
    updatedDaysAgo: 1,
    title: 'Cache search results per user',
    author: 'Alex Kim',
    checks: [approvals(1), evaluation('comments', 'rejected'), build(9002, 'approved')],
    threads: [
      onFile('Priya Shah', '/src/search/cache.ts', 20, 'What happens when the user loses access to a project?'),
      onFile('Priya Shah', '/src/search/cache.ts', 44, 'This key needs the tenant too.'),
      onFile('Kenji Mori', '/src/search/cache.ts', 9, 'Nit: the TTL reads better as a constant.'),
      rawThread(LIST_USER, 'Measure the hit rate before merging'),
    ],
    all: ['s3', 's2', 's1'],
    firstParent: ['s3', 's2', 's1'],
  },
  {
    id: 415,
    updatedDaysAgo: 0,
    title: 'Share search results with a link',
    author: 'Alex Kim',
    checks: [approvals(1), build(9003, 'approved')],
    all: ['l2', 'l1', 's3', 's2', 's1'],
    firstParent: ['l2', 'l1'],
  },
  {
    id: 406,
    updatedDaysAgo: 2,
    title: 'Fix the date format in the CSV export',
    author: 'Kenji Mori',
    autoComplete: true,
    checks: [evaluation('workItems', 'approved'), approvals(1), build(9004, 'approved')],
  },
  {
    id: 404,
    updatedDaysAgo: 3,
    title: 'Upgrade the charts library',
    author: 'Priya Shah',
    checks: [approvals(1), build(9005, 'rejected')],
    threads: [onFile('Ana Ruiz', '/package.json', 31, 'The new version drops the legend option we use.')],
  },
  {
    id: 412,
    updatedDaysAgo: 0,
    title: 'Show who can see a dashboard on its share dialog',
    author: 'Ana Ruiz',
    checks: [evaluation('workItems', 'approved'), approvals(2), evaluation('comments', 'approved'), build(9001, 'running')],
    threads: [
      onFile('Bo Lind', '/src/dashboards/ShareDialog.tsx', 58, 'Can we reuse the existing **AccessList** here?'),
      onFile('Bo Lind', '/src/dashboards/access.ts', 12, 'Missing a test for a dashboard with no owner.'),
      onFile('Cursor', '/src/dashboards/access.ts', 31, '### Owner check runs after the cache\n\nA removed owner can still read the dashboard for a minute.'),
    ],
  },
  {
    id: 401,
    updatedDaysAgo: 5,
    title: 'Retry failed webhooks with backoff',
    author: 'Bo Lind',
    required: [{ name: 'Marta Silva', vote: 0 }],
    checks: [approvals(1), evaluation('comments', 'approved'), build(9006, 'approved')],
    threads: [rawThread('Marta Silva', 'Looks good once the retry limit is configurable.', { status: 'fixed' })],
  },
  { id: 398, updatedDaysAgo: 8, title: 'New onboarding checklist', author: 'Marta Silva', isDraft: true, checks: [build(9007, 'approved')] },
]

const TIMELINE = {
  records: [
    { id: 'build', parentId: null, type: 'Stage', name: 'Build', state: 'completed', result: 'succeeded', order: 1 },
    { id: 'test', parentId: null, type: 'Stage', name: 'Test', state: 'inProgress', order: 2 },
    { id: 'test-phase', parentId: 'test', type: 'Phase', name: 'Test', state: 'inProgress' },
    { id: 'test-job', parentId: 'test-phase', type: 'Job', name: 'Unit tests', state: 'inProgress' },
    { id: 'deploy', parentId: null, type: 'Stage', name: 'Deploy preview', state: 'pending', order: 3 },
  ],
}

async function mockList(context: BrowserContext) {
  await mockPrList(context, { active: LIST_ROWS })
  const byId = new Map(LIST_ROWS.map((row) => [row.id, row]))
  await mockJson(context, /\/policy\/evaluations\?/, ({ url }: Captured) => {
    const artifact = decodeURIComponent(new URL(url).searchParams.get('artifactId')!)
    return { value: byId.get(Number(/(\d+)$/.exec(artifact)![1]))?.checks ?? [] }
  })
  await mockJson(context, /\/build\/builds\/\d+\/timeline/, TIMELINE)
  // Registered last, so it answers before the list that `mockPrList` serves: the stack needs each branch's head.
  await mockJson(context, /pullrequests\?searchCriteria\.status=active/, {
    value: LIST_ROWS.map((row) => ({
      ...rawListedPr(row, false),
      lastMergeSourceCommit: { commitId: row.all?.[0] ?? `head-${row.id}` },
      lastMergeTargetCommit: { commitId: 'main' },
    })),
  })
  await mockCommits(context, LIST_ROWS)
}

/** Another repository of the same organization, which only the mocks know. */
const API_REPO = LIVE.repo.replace('repo-demo-02', 'api-server')
const PR_TITLE = 'List who can see a dashboard'
const PR_DESCRIPTION = `The share dialog lists everyone who can open the dashboard, with their role.

Needs [the access endpoint](${API_REPO}/pullrequest/77) and [the role names](${API_REPO}/pullrequest/74) from the API.`

const WORK_ITEM_TITLES: Record<number, string> = { 4: 'Access list on share', 5: 'Roles in the share dialog' }
const PAGE_REVIEWERS = [
  { id: 'aaaaaaaa-0000-0000-0000-000000000001', displayName: 'Priya Shah', uniqueName: 'priya@example.com', vote: 10, isRequired: true },
  { id: 'aaaaaaaa-0000-0000-0000-000000000002', displayName: 'Kenji Mori', uniqueName: 'kenji@example.com', vote: 0 },
]

interface MockPr extends Branch {
  id: number
  title: string
  repo?: string
  status?: string
  /** Each reviewer's vote: 10 approved, 0 none. */
  reviews?: Record<string, number>
  checks?: unknown[]
}

const PAGE_PR: MockPr = { id: LIVE.prId, title: PR_TITLE, author: 'Ana Ruiz', all: ['e2', 'e1', 'd2', 'd1', 'c2', 'c1'], firstParent: ['e2', 'e1'] }
const STACK_PRS: MockPr[] = [
  {
    id: 405,
    title: 'Add the access model for shared dashboards',
    author: 'Alex Kim',
    reviews: { 'Priya Shah': 10, 'Kenji Mori': 10 },
    checks: [approvals(2), build(9101, 'approved')],
    all: ['c2', 'c1'],
    firstParent: ['c2', 'c1'],
  },
  {
    id: 409,
    title: 'Check access when a dashboard is shared',
    author: 'Bo Lind',
    reviews: { 'Priya Shah': 10 },
    checks: [approvals(1), build(9102, 'running')],
    all: ['d2', 'd1', 'c2', 'c1'],
    firstParent: ['d2', 'd1'],
  },
]
const LINKED_PRS: MockPr[] = [
  { id: 77, title: 'Add an endpoint that lists who can open a dashboard', author: 'Priya Shah', repo: 'api-server', reviews: { 'Ana Ruiz': 10 } },
  { id: 74, title: 'Name the roles in the access API', author: 'Kenji Mori', repo: 'api-server', status: 'completed' },
]

function rawPr({ id, title, author, repo = 'repo-demo-02', status = 'active', reviews = {}, all = [`head-${id}`] }: MockPr) {
  return {
    pullRequestId: id,
    title,
    description: id === LIVE.prId ? PR_DESCRIPTION : '',
    status,
    mergeStatus: 'succeeded',
    createdBy: { id: author, displayName: author },
    sourceRefName: `refs/heads/pr-${id}`,
    targetRefName: 'refs/heads/main',
    lastMergeSourceCommit: { commitId: all[0] },
    lastMergeTargetCommit: { commitId: 'main' },
    reviewers: Object.entries(reviews).map(([name, vote]) => ({ id: name, displayName: name, vote })),
    repository: { id: repo, name: repo, project: { id: 'agentic-azure-devops' } },
  }
}

/** The live pull request as the one that `PAGE_PR` describes, with two open pull requests under it and two linked ones. */
async function mockPrPage(context: BrowserContext, threads: ReturnType<typeof rawThread>[], pushes: Parameters<typeof mockFeed>[2] = []) {
  const edit = (text: string) =>
    text
      .replaceAll('Copilot Generated PR for work item #5', PR_TITLE)
      .replaceAll('workitem-5-create-beautiful-webpage', 'dashboard-access-list')
      .replaceAll('"createdBy":{"displayName":"copilot"', '"createdBy":{"displayName":"Ana Ruiz"')
      .replace('"reviewers":[]', () => `"reviewers":${JSON.stringify(PAGE_REVIEWERS)}`)
      .replace('"labels":[]', () => `"labels":${JSON.stringify(['dashboards', 'access'].map((name) => ({ id: name, name, active: true })))}`)
      .replace(/"description":"## TODO(?:[^"\\]|\\.)*"/, () => `"description":${JSON.stringify(PR_DESCRIPTION)}`)
  await mockFeed(context, threads, pushes, edit)
  const all = [PAGE_PR, ...STACK_PRS, ...LINKED_PRS]
  await mockJson(context, /\/pullrequests\?searchCriteria/i, { value: [PAGE_PR, ...STACK_PRS].map(rawPr) })
  await mockJson(context, /\/pullRequests\/\d+\?/, ({ url }: Captured) => rawPr(all.find(({ id }) => url.includes(`/pullRequests/${id}?`))!))
  await mockJson(context, /\/policy\/evaluations\?/, ({ url }: Captured) => {
    const artifact = decodeURIComponent(new URL(url).searchParams.get('artifactId')!)
    return { value: all.find(({ id }) => artifact.endsWith(`/${id}`))?.checks ?? [] }
  })
  await mockJson(context, /\/build\/builds\/\d+\/timeline/, TIMELINE)
  await mockCommits(context, [PAGE_PR, ...STACK_PRS])
  await mockWorkItems(context, { 4: { spent: 3.5, estimate: 8 }, 5: { spent: 6, estimate: 5 } })
  await context.route(/_apis\/wit\/workItems\?ids=/, async (route) => {
    const response = await route.fetch()
    const items = (await response.json()) as { id: number; fields: Record<string, unknown> }[]
    for (const item of items) item.fields['System.Title'] = WORK_ITEM_TITLES[item.id] ?? item.fields['System.Title']
    // The page reads only dates whose slashes are escaped, and JSON.parse drops the escapes.
    await route.fulfill({ response, body: JSON.stringify(items).replace(/"\/Date\((-?\d+)\)\/"/g, '"\\/Date($1)\\/"') })
  })
  // Without the live author's picture, the page draws the initials of the name that the mock gave them.
  await context.route(/MemberAvatars\/aad\./, (route) => route.abort())
}

const listRow = (page: Page, prId: number) => page.locator(`.repos-pr-list [role=row][href$="/pullrequest/${prId}"]`)

const SHOTS: Shot[] = [
  {
    name: 'pr-list',
    async take(context, page) {
      await mockList(context)
      await page.goto(`${LIVE.repo}/pullrequests?_a=active`)
      await listRow(page, 412).getByRole('button', { name: /^Status: / }).waitFor()
      await listRow(page, 409).getByRole('button', { name: /^Open comments/ }).waitFor()
      await page.waitForTimeout(1500)
      await listRow(page, 412).getByRole('button', { name: /^Status: / }).hover()
      await page.getByRole('dialog', { name: 'Status of pull request 412' }).waitFor()
      await page.waitForTimeout(500)
    },
  },
  {
    name: 'pr-page',
    async take(context, page) {
      await mockPrPage(context, [rawThread('Priya Shah', 'Should the owner come first? People look for them.')])
      await page.goto(`${LIVE.repo}/pullrequest/${LIVE.prId}`)
      await page.getByRole('region', { name: 'Merge order' }).waitFor()
      await page.locator('.azx-waiting').waitFor()
      await page.waitForTimeout(3000)
      await page.locator('.repos-pr-details-page').evaluate((element) => element.scrollTo(0, 0))
      await page.getByRole('button', { name: 'Copy prompt' }).first().click()
      await page.waitForTimeout(500)
    },
  },
  {
    name: 'pr-feed',
    async take(context, page) {
      await saveSettings(context, { openActiveComments: false })
      const resolved = (author: string, path: string, line: number, text: string, status = 'fixed') =>
        rawThread(author, text, { status, threadContext: { filePath: path, rightFileStart: { line, offset: 1 }, rightFileEnd: { line, offset: 5 } } })
      await mockPrPage(
        context,
        [
          rawThread('Priya Shah', 'Should the owner come first in the list? People look for them.'),
          resolved('Cursor', '/src/dashboards/AccessList.tsx', 18, '### Missing key on list items\n\nEach row needs a stable key.'),
          resolved('Cursor', '/src/dashboards/share.ts', 57, '### Cache is not cleared\n\nA removed person stays in the list.'),
          resolved('Cursor', '/src/dashboards/share.ts', 90, '### Role is not escaped\n\nA role name with markup breaks the row.', 'wontFix'),
          rawThread('Kenji Mori', 'Can we show the role as a tag, like on the team page?', { status: 'fixed' }),
          rawThread('Priya Shah', 'Looks good. Ship it once the build passes.', { status: 'closed' }),
          resolved('Cursor', '/src/dashboards/ShareDialog.tsx', 12, '### Dialog opens twice\n\nThe button handler runs on every render.'),
          rawThread('Bo Lind', 'Please add a test for a dashboard that nobody else can see.', { status: 'fixed' }),
          rawThread('Kenji Mori', 'The list needs a heading for screen readers.', { status: 'fixed' }),
        ],
        [
          { above: 1, commits: ['Put the owner first in the access list', 'Clear the cache when access changes'] },
          { above: 4, commits: ['Show roles as tags'] },
          { above: 6, commits: ['Add the access list to the share dialog', 'Read access from the new endpoint', 'Add tests'] },
        ],
      )
      await page.goto(`${LIVE.repo}/pullrequest/${LIVE.prId}`)
      await page.locator('.azx-waiting').waitFor()
      await page.getByRole('button', { name: /^3 resolved comments/ }).first().waitFor()
      await page.waitForTimeout(2000)
      await page.locator('.azx-waiting').getByRole('button', { name: '1 merged', exact: true }).click()
      await page.locator('.repos-pr-details-page').evaluate((element) => element.scrollTo(0, 455))
      await page.mouse.move(1270, 790)
      await page.waitForTimeout(1000)
    },
  },
  {
    name: 'files',
    async take(_, page) {
      await page.goto(`${HUE}/pullrequest/29?_a=files`)
      await page.locator('.azx-files-toolbar').getByRole('button', { name: 'Repository', exact: true }).click()
      await page.getByRole('treeitem', { name: 'src', exact: true }).click()
      await page.getByRole('treeitem', { name: 'router.js', exact: true }).click()
      await page.locator(`${FILE_VIEW} .view-line`).first().waitFor()
      await page.mouse.move(700, 790)
      await page.waitForTimeout(1500)
    },
  },
  {
    name: 'blame',
    async take(_, page) {
      await page.goto(`${HUE}/pullrequest/34?_a=files&path=/src/app.js`)
      const editor = page.locator(`${CODE_EDITOR}[${ATTR.commit}]`)
      await editor.locator('.view-line').first().waitFor()
      await page.getByRole('button', { name: 'Side-by-side', exact: true }).click()
      await editor.locator('.monaco-diff-editor.side-by-side').waitFor({ state: 'detached' })
      const line = editor.locator('.editor.modified .view-line', { hasText: 'express = require' })
      await page.waitForTimeout(1000)
      const box = (await line.boundingBox())!
      await page.mouse.click(box.x + 40, box.y + box.height / 2)
      const note = page.locator('.azx-blame-note', { hasText: / ago/ })
      await note.waitFor()
      await note.hover()
      await page.locator('.azx-blame-card').waitFor()
      await page.waitForTimeout(800)
    },
  },
]

async function capture(shot: Shot) {
  const context = await launchExtension(SCREEN)
  try {
    const page = context.pages()[0] ?? (await context.newPage())
    await page.addInitScript((css) => {
      document.addEventListener('DOMContentLoaded', () => document.head.append(Object.assign(document.createElement('style'), { textContent: css })))
    }, TIDY)
    try {
      await shot.take(context, page)
    } catch (error) {
      const seen = join(tmpdir(), `${shot.name}.failed.png`)
      await page.screenshot({ path: seen })
      throw new Error(`${shot.name}: the page did not get there. It looked like ${seen}`, { cause: error })
    }
    await page.screenshot({ path: `${OUT}${shot.name}.png` })
    console.log(`${shot.name}.png`)
  } finally {
    await context.unrouteAll({ behavior: 'ignoreErrors' })
    await context.close()
  }
}

const FEATURES = ['Status at a glance', 'Merge order', 'Folded feed', 'Whole-repo tree', 'Blame on click', 'Material icons']

/** A promo tile: the icon, the name and the tagline on Azure blue. The marquee also lists the main features. */
function tile(icon: string, wide: boolean) {
  const scale = wide ? 2 : 1
  return `<!DOCTYPE html>
<html><head><style>
  * { margin: 0; box-sizing: border-box; }
  body {
    width: 100vw; height: 100vh; display: flex; align-items: center; justify-content: ${wide ? 'flex-start' : 'center'};
    gap: ${wide ? 64 : 28}px; padding: 0 ${wide ? 140 : 32}px; overflow: hidden;
    font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif; color: #fff;
    background: radial-gradient(circle at 85% 15%, #1f7fd6 0%, transparent 55%), linear-gradient(135deg, #0a2a52 0%, #0b4a8f 100%);
  }
  /* 128 is the largest icon there is, so the marquee shows it at its own size. */
  img { width: ${wide ? 128 : 88}px; height: ${wide ? 128 : 88}px; border-radius: ${wide ? 28 : 20}px; box-shadow: 0 ${6 * scale}px ${24 * scale}px rgba(0, 0, 0, 0.35); }
  h1 { font-size: ${wide ? 84 : 34}px; font-weight: 700; letter-spacing: -0.02em; line-height: 1.05; }
  p { margin-top: ${10 * scale}px; font-size: ${wide ? 34 : 16}px; line-height: 1.3; color: #cfe6ff; max-width: ${wide ? 760 : 220}px; }
  ul { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 36px; padding: 0; list-style: none; max-width: 860px; }
  li { padding: 8px 18px; border-radius: 999px; background: rgba(255, 255, 255, 0.12); border: 1px solid rgba(255, 255, 255, 0.25); font-size: 22px; }
</style></head>
<body>
  <img src="${icon}" alt="">
  <div>
    <h1>Refined AzDO</h1>
    <p>A faster pull request workflow for Azure DevOps</p>
    ${wide ? `<ul>${FEATURES.map((feature) => `<li>${feature}</li>`).join('')}</ul>` : ''}
  </div>
</body></html>`
}

const PROMOS = [
  { name: 'promo-small', width: 440, height: 280 },
  { name: 'promo-marquee', width: 1400, height: 560 },
]

async function promos(names: string[]) {
  const icon = `data:image/png;base64,${(await readFile(new URL('../public/icon-128.png', import.meta.url))).toString('base64')}`
  const browser = await chromium.launch()
  try {
    for (const { name, width, height } of names.length ? PROMOS.filter((promo) => names.includes(promo.name)) : PROMOS) {
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
      await page.setContent(tile(icon, width > 1000))
      await page.screenshot({ path: `${OUT}${name}.png` })
      console.log(`${name}.png`)
    }
  } finally {
    await browser.close()
  }
}

const only = process.argv.slice(2)
await mkdir(OUT, { recursive: true })
for (const shot of SHOTS) if (only.length === 0 || only.includes(shot.name)) await capture(shot)
if (only.length === 0 || only.some((name) => name.startsWith('promo'))) await promos(only)
