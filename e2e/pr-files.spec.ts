import type { BrowserContext, Page } from '@playwright/test'
import { ATTR, CODE_EDITOR, DIFF_CARD, FILE_VIEW, TREE_ROW } from '../src/bridge/protocol'
import { expect, LIVE, mockJson, mockMergedPr, saveSettings, test, useDarkTheme } from './harness'

/** Completed. 38 changed files in nested folders, in a repository of 49 files. */
const NESTED = 'https://dev.azure.com/consultations/hue_out_there/_git/hue_out_there/pullrequest/29'
const FILES = `${LIVE.repo}/pullrequest/${LIVE.prId}?_a=files`

const treeRow = (page: Page, path: string) => page.locator(`${TREE_ROW}[${ATTR.path}="${path}"]:not([${ATTR.isComment}=true])`)
const card = (page: Page, path: string) => page.locator(`${DIFF_CARD}[${ATTR.path}="${path}"]`)
const search = (page: Page) => page.getByRole('combobox', { name: 'Search files by name or path' })
const toolbarButton = (page: Page, name: string) => page.locator('.azx-files-toolbar').getByRole('button', { name, exact: true })
const modelCount = (page: Page) => page.evaluate(() => (window as any).monaco?.editor.getModels().length ?? 0)

async function openRepository(page: Page) {
  await toolbarButton(page, 'Repository').click()
  await expect(search(page)).toBeFocused()
}

const mockItems = (context: BrowserContext, paths: string[]) =>
  mockJson(context, /\/items\?recursionLevel=Full/, { value: paths.map((path) => ({ path })) })

const mockText = (context: BrowserContext, path: string, body: string) =>
  context.route(
    (url) => url.pathname.endsWith('/items') && url.searchParams.get('path') === path,
    (route) => route.fulfill({ contentType: 'text/plain', body }),
  )

interface PageData {
  latestChanges: { changeEntries: { changeTrackingId: number; changeId: number; item: { path: string } }[] }
  discussionThreads: Record<string, unknown>[]
}

/** Changes the data that Azure DevOps puts in the page, to get a longer tree or a comment in it. */
const editPage = (context: BrowserContext, edit: (data: PageData) => void) =>
  context.route(/\/pullrequest\/\d+/, async (route) => {
    const response = await route.fetch()
    const body = (await response.text()).replace(
      /(<script id="dataProviders" type="application\/json">)([\s\S]*?)(<\/script>)/,
      (_, open: string, json: string, close: string) => {
        const all = JSON.parse(json)
        edit(all.data['ms.vss-code-web.pr-detail-data-provider'])
        // The page only reads dates whose slashes are escaped, and JSON.parse drops the escapes.
        const text = JSON.stringify(all).replace(/</g, '\\u003c').replace(/"\/Date\((-?\d+)\)\/"/g, '"\\/Date($1)\\/"')
        return open + text + close
      },
    )
    await route.fulfill({ response, body })
  })

function addFiles(data: PageData, paths: string[]) {
  const [sample] = data.latestChanges.changeEntries
  paths.forEach((path, index) =>
    data.latestChanges.changeEntries.push({ ...sample!, changeTrackingId: 1000 + index, changeId: 1000 + index, item: { ...sample!.item, path } }),
  )
}

test.describe('repository browser', () => {
  test('shows every file, finds one by a fuzzy path and opens it over the diff', async ({ page }) => {
    await page.goto(`${NESTED}?_a=files`)
    await openRepository(page)
    await expect(page.getByRole('treeitem', { name: 'bridge.js' })).toBeVisible()
    await expect(page.getByRole('treeitem', { name: 'signup-in.test.js' })).toHaveCount(0)

    await page.keyboard.type('sgntest')
    await expect(page.getByRole('option')).toHaveText(['signup-in.test.js__test__'])
    await page.keyboard.press('Enter')

    const view = page.locator(FILE_VIEW)
    await expect(view).toHaveAttribute(ATTR.path, '/__test__/signup-in.test.js')
    await expect(view).toHaveAttribute(ATTR.commit, /^[0-9a-f]{40}$/)
    await expect(view.locator('.view-line', { hasText: "const server = require('../app.js').server" })).toBeVisible()
    const colorCount = () => view.locator('.view-line span span').evaluateAll((all) => new Set(all.map((e) => getComputedStyle(e).color)).size)
    await expect.poll(colorCount).toBeGreaterThan(2)
    await expect(page.getByRole('link', { name: 'Open in Repos' })).toHaveAttribute('href', /path=%2F__test__%2Fsignup-in\.test\.js&version=GC[0-9a-f]{40}$/)

    await page.getByRole('button', { name: 'Copy path' }).click()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('__test__/signup-in.test.js')

    const editor = view.locator('> .monaco-editor')
    const wide = await editor.evaluate((element) => element.clientWidth)
    await page.setViewportSize({ width: 1200, height: 800 })
    await expect.poll(() => editor.evaluate((element) => element.clientWidth)).toBeLessThan(wide)

    await page.getByRole('button', { name: 'Close file' }).click()
    await expect(view).toHaveCount(0)
    await expect(page.locator(DIFF_CARD).first()).toBeVisible()
    expect(await modelCount(page)).toBe(0)
  })

  test('opens a changed file in the native diff without a reload, and starts from the file on screen', async ({ page }) => {
    await page.goto(`${NESTED}?_a=files&path=/out/styles/jsdoc-default.css`)
    await expect(page.locator(CODE_EDITOR)).toBeVisible()
    await openRepository(page)
    await expect(page.getByRole('treeitem', { name: 'jsdoc-default.css' })).toHaveClass(/azx-current/)
    await expect(page.getByRole('treeitem', { name: 'global.html' })).toBeVisible()
    await expect(page.getByRole('treeitem', { name: 'prettify.js' })).toHaveCount(0)

    await page.evaluate(() => Object.assign(window, { stillHere: true }))
    await search(page).fill('src/user-model')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/path=\/src\/user-model\.js/)
    await expect(page.locator(CODE_EDITOR)).toBeVisible()
    await expect(page.locator(FILE_VIEW)).toHaveCount(0)
    expect(await page.evaluate(() => 'stillHere' in window)).toBe(true)
    await expect(page.getByRole('option', { name: 'user-model.js src', exact: true })).toHaveClass(/azx-current/)
  })

  test('choosing a file in the native tree brings the diff back, even the file already selected', async ({ page }) => {
    await page.goto(`${NESTED}?_a=files&path=/app.js`)
    await expect(page.locator(CODE_EDITOR)).toBeVisible()
    const models = await modelCount(page)
    await openRepository(page)
    await page.getByRole('treeitem', { name: 'bridge.js' }).click()
    await expect(page.locator(FILE_VIEW)).toBeVisible()
    await expect(page.locator(CODE_EDITOR)).toBeHidden()

    await toolbarButton(page, 'Changes').click()
    await treeRow(page, '/app.js').click()
    await expect(page.locator(FILE_VIEW)).toHaveCount(0)
    await expect(page.locator(CODE_EDITOR)).toBeVisible()
    expect(await modelCount(page)).toBe(models)
  })

  test('works from the keyboard alone', async ({ context, page }) => {
    await mockItems(context, ['/src/app/main.ts', '/src/app/other.ts', '/src/util.ts', '/README.md'])
    await mockText(context, '/src/app/other.ts', 'export const answer = 42')
    await page.goto(FILES)
    await openRepository(page)
    const active = page.locator('.azx-repo-tree [aria-selected=true]')
    await expect(active).toHaveText('src')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowDown')
    await expect(active).toHaveText('app')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await expect(active).toHaveText('other.ts')
    await page.keyboard.press('Enter')
    await expect(page.locator(FILE_VIEW)).toContainText('answer')
    await page.keyboard.press('Escape')
    await expect(page.locator(FILE_VIEW)).toHaveCount(0)
    await page.keyboard.type('zzz')
    await expect(page.getByText('No files match.')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(active).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(search(page)).toHaveCount(0)
    await expect(treeRow(page, '/README.md')).toBeVisible()
  })

  test('stays fast with 20,000 files', async ({ context, page }) => {
    const areas = ['Billing', 'Identity', 'Reporting', 'Search', 'Payments']
    const nouns = ['Invoice', 'User', 'Template', 'Shipment', 'Product', 'Session', 'Policy', 'Message', 'Account', 'Audit']
    const paths = Array.from({ length: 20_000 }, (_, i) => {
      const noun = nouns[i % 10]
      return `/src/Company.${areas[i % 5]}/Features/${noun}s/Group${Math.floor(i / 400)}/${noun}Handler${i}.cs`
    })
    await mockItems(context, paths)
    await page.goto(FILES)
    await openRepository(page)
    await expect(page.getByRole('treeitem').first()).toBeVisible()
    const timings = await page.evaluate(async () => {
      const input = document.querySelector<HTMLInputElement>('.azx-repo-search input')!
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      const type = (text: string) => {
        setValue.call(input, text)
        input.dispatchEvent(new Event('input', { bubbles: true }))
      }
      const until = async (selector: string) => {
        while (!document.querySelector(`.azx-repo-tree ${selector}`)) await new Promise(requestAnimationFrame)
      }
      const results: Record<string, number> = {}
      for (const query of ['i', 'in', 'inv', 'invoicehandler1', 'billing invoice', 'ihndl199', 'session group12']) {
        const started = performance.now()
        type(query)
        await until('[role=listbox]')
        results[query] = Math.round(performance.now() - started)
        type('')
        await until('[role=tree]')
      }
      type('session group12')
      await until('[role=listbox]')
      return results
    })
    console.log('20,000 files, ms from a keystroke to new results on screen:', timings)
    for (const ms of Object.values(timings)) expect(ms).toBeLessThan(250)
    expect(await page.getByRole('option').count()).toBeLessThan(60)
    await expect(page.getByText(/^Best 200 of [\d,]+ matches$/)).toBeVisible()
  })
})

test.describe('file view', () => {
  test('says so when a file is binary or too large', async ({ context, page }) => {
    await mockItems(context, ['/logo.png', '/huge.log'])
    await mockText(context, '/logo.png', '\u0089PNG\r\n\0\0\0\rIHDR')
    await mockText(context, '/huge.log', 'x'.repeat(6_000_000))
    await page.goto(FILES)
    await openRepository(page)
    await page.getByRole('treeitem', { name: 'logo.png' }).click()
    await expect(page.getByText('This is a binary file')).toBeVisible()
    await page.getByRole('treeitem', { name: 'huge.log' }).click()
    await expect(page.getByText('This file is too large to show here (6 MB).')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Open it in Repos' })).toBeVisible()
  })

  test('shows plain text at once, then loads the editor that this page has not needed yet', async ({ context, page }) => {
    await mockItems(context, ['/late.ts'])
    await mockText(context, '/late.ts', 'const late = true')
    let letEditorLoad = () => {}
    const held = new Promise<void>((resolve) => (letEditorLoad = resolve))
    await context.route(/monaco-editor.*\.js/, (route) => held.then(() => route.continue()))
    await page.goto(FILES)
    await openRepository(page)
    await page.getByRole('treeitem', { name: 'late.ts' }).click()
    await expect(page.locator(`${FILE_VIEW} > pre`)).toHaveText('const late = true')
    letEditorLoad()
    await expect(page.locator(`${FILE_VIEW} .view-line`)).toHaveText(/const\slate\s=\strue/)
    await expect(page.locator(`${FILE_VIEW} > pre`)).toHaveCount(0)
  })

  test('follows the theme of the page', async ({ context, page }) => {
    await mockItems(context, ['/a.ts'])
    await mockText(context, '/a.ts', 'const a = 1')
    await page.goto(FILES)
    await openRepository(page)
    await page.getByRole('treeitem', { name: 'a.ts' }).click()
    const editor = page.locator(`${FILE_VIEW} .monaco-editor`).first()
    await expect(editor).toHaveClass(/\bvs(\s|$)/)
    await useDarkTheme(page)
    await expect(editor).toHaveClass(/\bvs-dark\b/)
  })
})

test.describe('hiding tests', () => {
  test('hides tests and the folders left empty in the tree, the cards and the repository, and remembers it', async ({ context, page }) => {
    await editPage(context, (data) => addFiles(data, ['/src/util.test.ts', '/src/util.ts', '/pkg/__tests__/a.ts', '/pkg/__tests__/b.ts']))
    await mockItems(context, ['/src/util.test.ts', '/src/util.ts', '/pkg/__tests__/a.ts', '/README.md'])
    await page.goto(FILES)
    await expect(treeRow(page, '/src/util.test.ts')).toBeVisible()
    await expect(card(page, '/src/util.test.ts')).toBeVisible()

    await toolbarButton(page, 'Hide tests').click()
    await expect(toolbarButton(page, 'Hide tests')).toHaveText('3 tests hidden')
    await expect(treeRow(page, '/src/util.test.ts')).toBeHidden()
    await expect(treeRow(page, '/pkg/__tests__')).toBeHidden()
    await expect(treeRow(page, '/src/util.ts')).toBeVisible()
    await expect(treeRow(page, '/README.md')).toBeVisible()
    await expect(card(page, '/src/util.test.ts')).toBeHidden()
    await expect(card(page, '/src/util.ts')).toBeVisible()

    await openRepository(page)
    await expect(toolbarButton(page, 'Hide tests')).toHaveText('2 tests hidden')
    await expect(page.getByRole('treeitem')).toHaveText(['src', 'README.md'])

    await page.reload()
    await expect(toolbarButton(page, 'Hide tests')).toHaveAttribute('aria-pressed', 'true')
    await toolbarButton(page, 'Changes').click()
    await expect(treeRow(page, '/src/util.test.ts')).toBeHidden()
    await toolbarButton(page, 'Hide tests').click()
    await expect(treeRow(page, '/src/util.test.ts')).toBeVisible()
  })

  test('a long tree still scrolls through every visible row, and keyboard focus skips the hidden ones', async ({ context, page }) => {
    const number = (index: number) => String(index).padStart(3, '0')
    const hidden = Array.from({ length: 200 }, (_, i) => `/aaa/__tests__/case-${number(i)}.ts`)
    const shown = Array.from({ length: 150 }, (_, i) => [`/lib/mod-${number(i)}.ts`, `/lib/mod-${number(i)}.test.ts`]).flat()
    await editPage(context, (data) => addFiles(data, [...hidden, ...shown]))
    await page.goto(FILES)
    await expect(treeRow(page, '/aaa/__tests__/case-000.ts')).toBeVisible()
    await toolbarButton(page, 'Hide tests').click()
    await expect(toolbarButton(page, 'Hide tests')).toHaveText('350 tests hidden')

    const seen = new Set<string>()
    const first = treeRow(page, '/lib/mod-000.ts')
    await expect(first).toBeInViewport()
    await first.hover()
    const onScreen = () =>
      page.locator(`${TREE_ROW}[${ATTR.isFolder}=false]:not([data-azx-hidden])`).evaluateAll((rows) => {
        const pane = rows[0]!.closest('.v-scroll-auto')!.getBoundingClientRect()
        const inside = rows.filter((row) => row.getBoundingClientRect().bottom > pane.top && row.getBoundingClientRect().top < pane.bottom)
        return inside.map((row) => row.getAttribute('data-azx-path')!)
      })
    await expect(async () => {
      for (const path of await onScreen()) seen.add(path)
      await page.mouse.wheel(0, 400)
      expect(seen).toContain('/README.md')
    }).toPass({ intervals: [80] })
    expect(seen.size).toBe(150 + 3)

    await first.focus()
    await page.keyboard.press('ArrowDown')
    await expect(treeRow(page, '/lib/mod-001.ts')).toBeFocused()
    await page.keyboard.press('ArrowUp')
    await expect(first).toBeFocused()
  })
})

/** What the tag next to the file name says. CSS draws it, so it is not in the text of the row. */
const tag = (page: Page, path: string) =>
  treeRow(page, path).evaluate((row) => {
    const label = row.querySelector('.bolt-tree-cell .text-ellipsis')!.parentElement!
    const { content } = getComputedStyle(label, '::after')
    return content === 'none' ? null : content.replaceAll('"', '')
  })

test.describe('files of other pull requests', () => {
  test('tags them, and hides the ones that are not mine at all', async ({ context, page }) => {
    await mockMergedPr(context)
    await page.goto(FILES)
    await expect.poll(() => tag(page, '/index.html')).toBe('!10291')
    expect(await tag(page, '/README.md')).toBe('also !10291')
    expect(await tag(page, '/.gitignore')).toBeNull()

    await toolbarButton(page, 'Only my changes').click()
    await expect(toolbarButton(page, 'Only my changes')).toHaveText('1 from other PRs hidden')
    await expect(treeRow(page, '/index.html')).toBeHidden()
    await expect(card(page, '/index.html')).toBeHidden()
    await expect(treeRow(page, '/README.md')).toBeVisible()
    await expect(treeRow(page, '/.gitignore')).toBeVisible()
  })

  test('a PR with nothing of others has no tags and no toggle', async ({ page }) => {
    await page.goto(FILES)
    await expect(toolbarButton(page, 'Hide tests')).toBeVisible()
    await expect(treeRow(page, '/README.md')).toBeVisible()
    await expect(toolbarButton(page, 'Only my changes')).toHaveCount(0)
    expect(await tag(page, '/README.md')).toBeNull()
  })

  test('the native filter, review checkboxes and comments still work on tagged and hidden rows', async ({ context, page }) => {
    await mockMergedPr(context)
    await editPage(context, (data) => {
      addFiles(data, ['/src/util.test.ts'])
      const comment = data.discussionThreads.at(-1)!
      const at = (line: number) => ({ rightFileStart: { line, offset: 1 }, rightFileEnd: { line, offset: 2 } })
      data.discussionThreads.push({ ...comment, id: 990_001, status: 1, threadContext: { filePath: '/README.md', ...at(3) } })
      data.discussionThreads.push({ ...comment, id: 990_002, status: 1, threadContext: { filePath: '/index.html', ...at(3) } })
    })
    await page.goto(FILES)
    await toolbarButton(page, 'Hide tests').click()
    await toolbarButton(page, 'Only my changes').click()
    const commentOn = (path: string) => page.locator(`${TREE_ROW}[${ATTR.path}="${path}"][${ATTR.isComment}=true]`)
    await expect(commentOn('/README.md')).toBeVisible()
    await expect(commentOn('/index.html')).toBeHidden()
    expect(await tag(page, '/README.md')).toBe('also !10291')

    const box = treeRow(page, '/README.md').getByRole('checkbox')
    await treeRow(page, '/README.md').hover()
    await box.click()
    await expect(box).toHaveAttribute('aria-checked', 'true')

    await commentOn('/README.md').click()
    await expect(page).toHaveURL(/path=\/README\.md/)

    await page.locator('.repos-compare-filter button').click()
    await page.getByText('Keyword', { exact: true }).click()
    const keyword = page.getByPlaceholder('Search keyword')
    await keyword.fill('gitignore')
    await keyword.press('Enter')
    await expect(treeRow(page, '/.gitignore')).toBeVisible()
    await expect(treeRow(page, '/README.md')).toHaveCount(0)
    await expect(toolbarButton(page, 'Only my changes')).toHaveText('0 from other PRs hidden')
  })
})

test('the tree controls come back after leaving the page and going back', async ({ page }) => {
  await page.goto(FILES)
  await expect(toolbarButton(page, 'Repository')).toBeVisible()
  await page.locator('#__bolt-tab-overview').click()
  await expect(page.locator('.repos-compare-toolbar')).toHaveCount(0)
  await page.goBack()
  await expect(toolbarButton(page, 'Repository')).toBeVisible()
})

test('a new file shows its name in blue, without the + tag', async ({ context, page }) => {
  await page.goto(FILES)
  const name = (path: string) => treeRow(page, path).locator('.bolt-tree-cell .text-ellipsis').first()
  const plus = treeRow(page, '/index.html').locator('.bolt-pill')
  const blue = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('span'))
    probe.style.color = 'var(--communication-foreground)'
    const color = getComputedStyle(probe).color
    probe.remove()
    return color
  })
  await expect(name('/index.html')).toHaveCSS('color', blue)
  await expect(plus).toBeHidden()
  await expect(name('/README.md')).not.toHaveCSS('color', blue)

  await saveSettings(context, { colorNewFiles: false })
  await expect(plus).toBeVisible()
  await expect(name('/index.html')).not.toHaveCSS('color', blue)
})
