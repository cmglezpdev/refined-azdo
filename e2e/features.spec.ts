import type { BrowserContext, Locator, Page } from '@playwright/test'
import { FEATURE_GROUPS, type FeatureKey } from '../src/app/features'
import type { Settings } from '../src/app/settings'
import { ATTR, CODE_EDITOR, FILE_VIEW, TREE_ROW } from '../src/bridge/protocol'
import { MARK } from '../src/constants'
import { expect, LIVE, mockJson, mockMergedPr, mockPrList, mockWorkItems, rawThread, saveSettings, signInAs, test, type ListedPr } from './harness'

const PR = `${LIVE.repo}/pullrequest/${LIVE.prId}`
const FILES = `${PR}?_a=files`
const list = (tab: string) => `${LIVE.repo}/pullrequests?_a=${tab}`

const SWITCHES = FEATURE_GROUPS.flatMap(({ features }) => features.map(({ key }) => key))
const ALL_OFF: Partial<Settings> = { ...Object.fromEntries(SWITCHES.map((key) => [key, false])), autoCloseBotSummaries: 'off' }
const only = (...keys: FeatureKey[]): Partial<Settings> => ({ ...ALL_OFF, ...Object.fromEntries(keys.map((key) => [key, true])) })

const OURS = ['.azx:not(.azx-root)', '.azx-root > :not(.azx-toasts:empty)', ...Object.values(MARK).map((mark) => `[${mark}]`)].join(', ')

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const treeRow = (page: Page, path: string) => page.locator(`${TREE_ROW}[${ATTR.path}="${path}"]`)
const listRow = (page: Page, prId: number) => page.locator(`.repos-pr-list [role=row][href$="/pullrequest/${prId}"]`)
const pill = (page: Page) => page.getByRole('link', { name: /^After !/ })
const tabsOfMine = (page: Page) => page.locator('.repos-pr-section-card').filter({ has: page.getByRole('heading', { name: 'Created by me' }) }).getByRole('tab')
const filterField = (page: Page, name: string) => page.getByRole('toolbar', { name: 'Filter bar' }).getByRole('button', { name: new RegExp(`^${name}`) })

const MINE: ListedPr[] = [
  { id: 109, threads: [rawThread('Ana Ruiz', 'Rename this')] },
  { id: 108, tags: ['hotfix'], conflicts: true },
  { id: 107 },
]
const expectListed = (page: Page, prIds: number[]) =>
  expect
    .poll(() =>
      page
        .locator('.repos-pr-list [role=row][href*="/pullrequest/"]:visible')
        .evaluateAll((rows) => rows.map((row) => Number(row.getAttribute('href')!.split('/').pop()))),
    )
    .toEqual(prIds)

interface Visit {
  name: string
  url: string
  mock: (context: BrowserContext) => Promise<unknown>
  native: (page: Page) => Locator
  ours: (page: Page) => Locator[]
}

const VISITS: Visit[] = [
  {
    name: 'the Active list',
    url: list('active'),
    mock: async (context) => {
      await mockMergedPr(context)
      await mockJson(context, /\/policy\/evaluations\?/, { value: [] })
    },
    native: (page) => listRow(page, LIVE.prId),
    ours: (page) => [
      listRow(page, LIVE.prId).getByRole('button', { name: /^Open comments/ }),
      pill(page),
      listRow(page, LIVE.prId).getByRole('button', { name: 'Status: Ready to merge' }),
      filterField(page, 'Conflicts'),
    ],
  },
  {
    name: 'the Mine list',
    url: list('mine'),
    mock: (context) => mockPrList(context, { mine: MINE }),
    native: (page) => listRow(page, 109),
    ours: (page) => [listRow(page, 109).getByRole('button', { name: /^Open comments/ }), tabsOfMine(page)],
  },
  {
    name: 'a pull request',
    url: PR,
    mock: async (context) => {
      await mockMergedPr(context)
      await mockWorkItems(context, { 4: { spent: 3.5, estimate: 8 } })
      await signInAs(context, LIVE.authorId)
    },
    native: (page) => page.locator('.activity-feed-list .repos-discussion-thread'),
    ours: (page) => [
      button(page, 'Copy target branch'),
      page.getByRole('region', { name: 'Merge order' }),
      page.getByRole('list', { name: 'Waiting on' }).getByRole('link', { name: /^!7 / }),
      page.locator('.azx-work-time').getByText('3.5h / 8h'),
      page.locator('.repos-pr-header').getByRole('button', { name: 'Copy prompt' }),
      page.locator('.repos-discussion-thread').getByRole('button', { name: 'Copy prompt' }),
    ],
  },
  {
    name: 'the Files tab',
    url: FILES,
    mock: mockMergedPr,
    native: (page) => treeRow(page, '/README.md'),
    ours: (page) => [
      button(page, 'Repository'),
      button(page, 'Hide tests'),
      button(page, 'Only my changes'),
      treeRow(page, '/README.md').locator('[data-azx-tag]'),
      treeRow(page, '/README.md').locator('[data-azx-icon]'),
      page.locator('[data-azx-color-new-files] .bolt-page'),
    ],
  },
]

for (const { name, url, mock, native, ours } of VISITS) {
  test(`with every feature off, ${name} is as Azure DevOps made it`, async ({ context, page }) => {
    await mock(context)
    const calls: string[] = []
    context.on('request', (request) => {
      if (/api-version=7\.1|_apis\/connectionData/.test(request.url())) calls.push(request.url())
    })
    await page.goto(url)
    for (const element of ours(page)) await expect(element.first()).toBeVisible()
    expect(calls).not.toHaveLength(0)

    await saveSettings(context, ALL_OFF)
    await expect(page.locator(OURS)).toHaveCount(0)
    await expect(native(page).first()).toBeVisible()

    await page.reload()
    calls.length = 0
    await expect(native(page).first()).toBeVisible()
    await page.waitForTimeout(2000)
    await expect(page.locator(OURS)).toHaveCount(0)
    expect(calls).toEqual([])
  })
}

test('a saved filter and a chosen tab hide nothing while their feature is off, and the filter is kept', async ({ context, page }) => {
  await mockPrList(context, { mine: MINE })
  await page.goto(list('mine'))
  await tabsOfMine(page).filter({ hasText: 'Open comments' }).click()
  await expectListed(page, [109])
  await saveSettings(context, { sectionTabs: false })
  await expectListed(page, [109, 108, 107])
  await expect(tabsOfMine(page)).toHaveCount(0)

  await page.locator('#__bolt-filter').click()
  await filterField(page, 'Conflicts').click()
  await page.getByRole('menuitemcheckbox', { name: 'Has conflicts' }).click()
  await expectListed(page, [108])
  await saveSettings(context, { prFilters: false, sectionTabs: true })
  await expect(tabsOfMine(page)).toHaveText(['All3', 'Open comments1', 'Conflicts1'])
  await expectListed(page, [109])
  await expect(filterField(page, 'Conflicts')).toHaveCount(0)

  await page.reload()
  await expect(tabsOfMine(page).first()).toBeVisible()
  await expect(page.getByRole('toolbar', { name: 'Filter bar' })).toHaveCount(0)

  await saveSettings(context, { prFilters: true, sectionTabs: false })
  await page.reload()
  await expectListed(page, [108])
})

test('without the tabs, the filter still offers the tags of rows far below, and reads no comments', async ({ context, page }) => {
  await saveSettings(context, only('prFilters'))
  const mine = Array.from({ length: 60 }, (_, index): ListedPr => ({ id: 1000 - index, tags: index === 58 ? ['deep'] : [] }))
  await mockPrList(context, { mine })
  const threads = await mockJson(context, /pullRequests\/\d+\/threads/, { value: [] })
  await page.goto(list('mine'))
  await page.locator('#__bolt-filter').click()
  await filterField(page, 'Tags').click()
  const deep = page.getByRole('menuitemcheckbox', { name: 'deep' })
  await expect(deep).toBeVisible()
  expect(threads).toHaveLength(0)
  await deep.click()
  await expectListed(page, [942])
  await expect.poll(() => threads.length).toBe(60)
})

test('without the preview, the avatars open no card and the native tooltip of the count works', async ({ context, page }) => {
  await page.goto(list('active'))
  const row = listRow(page, LIVE.prId)
  await expect(row.getByRole('button', { name: /^Open comments/ })).toBeVisible()
  await saveSettings(context, { commentPreview: false })
  const authors = row.getByRole('img', { name: /^Open comments: .*copilot \d+/ })
  await expect(authors).toBeVisible()
  await expect(row.getByRole('button', { name: /^Open comments/ })).toHaveCount(0)

  await row.locator('.repos-pr-list-comment-count').hover()
  await expect(page.locator('.bolt-tooltip')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  const box = (await authors.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(page).toHaveURL(new RegExp(`/pullrequest/${LIVE.prId}`))
})

test('the prompt menu and the prompts of the comments turn off on their own', async ({ context, page }) => {
  const menu = page.locator('.repos-pr-header').getByRole('button', { name: 'Copy prompt' })
  const onComments = page.locator('.repos-discussion-thread').getByRole('button', { name: 'Copy prompt' })
  await saveSettings(context, only('promptMenu'))
  await page.goto(PR)
  await expect(menu).toBeVisible()
  await expect(page.locator('.repos-discussion-thread').first()).toBeVisible()
  await expect(onComments).toHaveCount(0)
  await saveSettings(context, only('commentPrompts'))
  await expect(onComments.first()).toBeVisible()
  await expect(menu).toHaveCount(0)
})

test('hidden files come back when the button that hides them is off', async ({ context, page }) => {
  await mockMergedPr(context)
  await saveSettings(context, { testGlobs: ['**/.gitignore'], hideTests: true, hideOtherPrFiles: true })
  await page.goto(FILES)
  await expect(treeRow(page, '/.gitignore')).toBeHidden()
  await expect(treeRow(page, '/index.html')).toBeHidden()

  await saveSettings(context, { hideTestsButton: false })
  await expect(treeRow(page, '/.gitignore')).toBeVisible()
  await expect(button(page, 'Hide tests')).toHaveCount(0)
  await expect(treeRow(page, '/index.html')).toBeHidden()

  await saveSettings(context, { onlyMyChangesButton: false })
  await expect(treeRow(page, '/index.html')).toBeVisible()
  await expect(button(page, 'Only my changes')).toHaveCount(0)
  await expect(page.locator('[data-azx-tag]')).toHaveCount(2)

  await saveSettings(context, { onlyMyChangesButton: true, hideOtherPrFiles: false, otherPrChanges: false })
  await expect(button(page, 'Only my changes')).toBeVisible()
  await expect(page.locator('[data-azx-tag]')).toHaveCount(0)
})

test('with the repository tree off, the native tree and diff show again, also after a reload', async ({ context, page }) => {
  await mockJson(context, /\/items\?recursionLevel=Full/, { value: [{ path: '/README.md' }, { path: '/other.ts' }] })
  await context.route(
    ({ pathname, searchParams }) => pathname.endsWith('/items') && searchParams.get('path') === '/other.ts',
    (route) => route.fulfill({ contentType: 'text/plain', body: 'const other = 1' }),
  )
  await page.goto(`${FILES}&path=/README.md`)
  await button(page, 'Repository').click()
  await page.getByRole('treeitem', { name: 'other.ts' }).click()
  await expect(page.locator(FILE_VIEW)).toBeVisible()
  await expect(page.locator(CODE_EDITOR)).toBeHidden()

  await saveSettings(context, { repositoryTree: false })
  await expect(page.locator(FILE_VIEW)).toHaveCount(0)
  await expect(page.locator(CODE_EDITOR)).toBeVisible()
  await expect(treeRow(page, '/README.md')).toBeVisible()
  await expect(button(page, 'Repository')).toHaveCount(0)

  await page.reload()
  await expect(button(page, 'Hide tests')).toBeVisible()
  await expect(treeRow(page, '/README.md')).toBeVisible()
  await expect(page.locator('.azx-repo-pane')).toHaveCount(0)
})

test('with Material icons off, the Repository tree and the file view use the icons of Azure DevOps', async ({ context, page }) => {
  await mockJson(context, /\/items\?recursionLevel=Full/, { value: [{ path: '/src/a.ts' }, { path: '/b.ts' }] })
  await saveSettings(context, { materialIcons: false })
  await page.goto(FILES)
  await button(page, 'Repository').click()
  const glyph = (name: string) => page.getByRole('treeitem', { name }).locator('.fabric-icon.medium')
  const nativeGlyph = treeRow(page, '/.gitignore').locator('.icon-margin.fabric-icon')
  const drawn = (icon: Locator) => icon.evaluate((element) => getComputedStyle(element, '::before').content)
  await expect(glyph('src')).toBeVisible()
  expect(await drawn(glyph('b.ts'))).toBe(await drawn(nativeGlyph))
  expect(await drawn(glyph('src'))).not.toBe(await drawn(glyph('b.ts')))
  await expect(page.locator('[data-azx-icon]')).toHaveCount(0)
})
