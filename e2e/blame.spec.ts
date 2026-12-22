import type { BrowserContext, Locator, Page } from '@playwright/test'
import { ATTR, CODE_EDITOR, FILE_VIEW } from '../src/bridge/protocol'
import { expect, LIVE, mockJson, saveSettings, test, type Captured } from './harness'

/* In the live PR, README.md line 1 is from f62afaf, line 153 from 82c5d6f on main, and 9858edb added .gitignore. */
const HEAD = 'f62afafbbe2c9ca1cf842cc77aea88d15b077092'
const FIRST = '9858edb4c6352c9df0ff9447ea40a638e67c45d4'
const MAIN = '82c5d6f12782629fc3fcaca5a00956ba100e9e29'
const PR_PAGE = `${LIVE.repo}/pullrequest/${LIVE.prId}`
const THIS_PR_NOTE = /^This PR\s*copilot, \d+ years? ago · docs: enhance README/
const MAIN_NOTE = /^System Administrator, \d+ years? ago · Added README\.md$/

const note = (page: Page) => page.locator('.azx-blame-note')
const lineOf = (editor: Locator, line: number) => editor.locator('.lines-content > .view-lines > .view-line').nth(line - 1)

/** Where the code of a drawn line ends, without the room it keeps for the note. */
const codeEnd = (line: Locator) =>
  line.evaluate((element) => Math.max(...[...element.querySelectorAll('span > span:not(.azx-line-end)')].map((token) => token.getBoundingClientRect().right)))
const stripes = (page: Page) => page.locator('.azx-other-pr-line')
const side = (page: Page, name: 'original' | 'modified') => page.locator(`.editor.${name}`)

async function openFile(page: Page, path: string, query = '') {
  await page.goto(`${PR_PAGE}?_a=files${query}&path=${path}`)
  await expect(page.locator(`${CODE_EDITOR}[${ATTR.commit}]`)).toBeVisible()
  await expect(page.locator('.lines-content > .view-lines > .view-line').first()).toBeVisible()
}

/** Clicks the code of a line, found by its number in the margin as a reader would. */
async function clickLine(editor: Locator, line: number) {
  const row = editor.locator('.margin-view-overlays > div', { has: editor.page().locator(`.line-numbers:text-is("${line}")`) })
  const margin = (await row.boundingBox())!
  await editor.page().mouse.click(margin.x + margin.width + 20, margin.y + margin.height / 2)
}

test('a click on a line shows who last changed it, on both sides and inline', async ({ page }) => {
  await openFile(page, '/README.md')
  const right = side(page, 'modified')
  await clickLine(right, 1)
  await expect(note(page)).toHaveText(/Loading blame…|This PR/, { timeout: 100 })
  await expect(note(page)).toHaveText(THIS_PR_NOTE)
  const code = (await lineOf(right, 1).boundingBox())!
  const shown = (await note(page).boundingBox())!
  expect(shown.x).toBeGreaterThanOrEqual(await codeEnd(lineOf(right, 1)))
  expect(Math.abs(shown.y - code.y)).toBeLessThan(4)

  await note(page).hover()
  const card = page.getByRole('dialog', { name: 'Commit that last changed this line' })
  await expect(card).toContainText('docs: enhance README with comprehensive documentation and add pr_summary')
  await expect(card).toContainText('Added by this PR')
  await expect(card.locator('time')).toHaveAttribute('datetime', '2025-11-27T11:22:07Z')
  await expect(card.getByRole('link', { name: 'Commit f62afafb' })).toHaveAttribute('href', `${LIVE.repo}/commit/${HEAD}`)
  await page.mouse.move(700, 60)
  await expect(card).toBeHidden()

  await note(page).focus()
  await expect(card).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(card.getByRole('link')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(card).toBeHidden()

  await clickLine(right, 1)
  await expect(note(page)).toHaveCount(0)

  await clickLine(side(page, 'original'), 2)
  await expect(note(page)).toHaveText(MAIN_NOTE)
  await expect(note(page).locator('.azx-blame-old')).toHaveText(/years? ago/)

  await page.locator('button:has-text("Side-by-side")').last().click()
  const deleted = page.locator(`[${ATTR.originalLine}="1"] > .view-line`)
  await expect(deleted).toHaveCount(2)
  const box = (await deleted.nth(0).boundingBox())!
  await page.mouse.click(box.x + 20, box.y + box.height / 2)
  await expect(note(page)).toHaveText(MAIN_NOTE)
  expect(Math.abs((await note(page).boundingBox())!.y - box.y)).toBeLessThan(4)

  await clickLine(right, 1)
  await expect(note(page)).toHaveText(THIS_PR_NOTE)
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.press('Meta+ArrowDown')
  await clickLine(right, 153)
  await expect(note(page)).toHaveText(MAIN_NOTE)

  await expect(page.locator('.azx-other-pr-note')).toHaveCount(0)
  await expect(stripes(page)).toHaveCount(0)
})

test('reads the history of the file on screen before any click', async ({ page }) => {
  const annotated = page.waitForResponse((response) => /annotate-git-diffs/.test(response.request().postData() ?? '') && response.request().postData()!.includes(`GC${HEAD}`))
  await openFile(page, '/README.md')
  await annotated
  await clickLine(side(page, 'modified'), 1)
  await expect(note(page)).toHaveText(/copilot, \d+ years? ago · docs: enhance README/, { timeout: 500 })
  await expect(note(page)).toHaveText(THIS_PR_NOTE)
})

test('puts the note after the end of a long line, where a scroll to the right reaches it', async ({ page }) => {
  await openFile(page, '/README.md')
  const right = side(page, 'modified')
  // The longest line of the file, far wider than the editor.
  await clickLine(right, 7)
  await expect(note(page)).toHaveText(/ ago · /)
  expect((await note(page).boundingBox())!.x).toBeGreaterThanOrEqual(await codeEnd(lineOf(right, 7)))

  const view = right.locator('.editor-scrollable')
  const box = (await view.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await expect(async () => {
    // Monaco scrolls one step per wheel event, as a trackpad sends many.
    for (let step = 0; step < 20; step++) await page.mouse.wheel(500, 0)
    const shown = (await note(page).boundingBox())!
    expect(shown.x).toBeGreaterThanOrEqual(box.x)
    expect(shown.x + shown.width).toBeLessThanOrEqual(box.x + box.width)
  }).toPass()
})

test('follows a file that the PR moved and edited, on both sides', async ({ page }) => {
  // Completed. It moves /app.js to /src/app.js and changes three lines in it.
  await page.goto('https://dev.azure.com/consultations/hue_out_there/_git/hue_out_there/pullrequest/34?_a=files&path=/src/app.js')
  await expect(page.locator(`${CODE_EDITOR}[${ATTR.commit}] .lines-content > .view-lines > .view-line`).first()).toBeVisible()
  await clickLine(side(page, 'modified'), 12)
  await expect(note(page)).toHaveText(/pnwjce, .* ago/)
  await clickLine(side(page, 'modified'), 7)
  await expect(note(page)).toHaveText(/Alistair Blake, .* ago/)
  await clickLine(side(page, 'original'), 2)
  await expect(note(page)).toHaveText(/Karl Polintan, .* ago/)
})

test('selecting text does not ask for blame', async ({ page }) => {
  await openFile(page, '/README.md')
  const line = (await side(page, 'modified').locator('.lines-content > .view-lines > .view-line').nth(2).boundingBox())!
  await page.mouse.move(line.x + 5, line.y + 9)
  await page.mouse.down()
  await page.mouse.move(line.x + 120, line.y + 9, { steps: 5 })
  await page.mouse.up()
  await expect(side(page, 'modified').locator('.selected-text').first()).toBeVisible()
  await expect(note(page)).toHaveCount(0)
})

test('blames the version on screen when one update is picked', async ({ page }) => {
  const asked = page.waitForRequest((request) => request.url().includes(`itemVersion.version=${FIRST}`))
  await openFile(page, '/README.md', '&base=2&iteration=3')
  const editor = page.locator(CODE_EDITOR)
  await expect(editor).toHaveAttribute(ATTR.originalCommit, FIRST)
  await clickLine(side(page, 'original'), 1)
  await asked
  await expect(note(page)).toHaveText(MAIN_NOTE)
})

test('works in the list of all changed files', async ({ page }) => {
  await page.goto(`${PR_PAGE}?_a=files`)
  const readme = page.locator(`.repos-summary-header[${ATTR.path}="/README.md"]`)
  await readme.locator('[data-mline="5"]').click()
  await expect(note(page)).toHaveText(THIS_PR_NOTE)
  await readme.locator('.removed[data-oline="1"]').click()
  await expect(note(page)).toHaveText(MAIN_NOTE)
  await readme.locator('.unchanged[data-mline="155"]').click()
  await expect(note(page)).toHaveText(MAIN_NOTE)
})

test('works in our own file viewer', async ({ page }) => {
  await openFile(page, '/README.md')
  await page.evaluate(
    ({ className, path, commit, head }) => {
      const view = document.createElement('div')
      view.className = className
      view.setAttribute(path, '/index.html')
      view.setAttribute(commit, head)
      view.style.cssText = 'position:fixed;inset:300px 40px 40px 600px;z-index:500'
      document.body.append(view)
      const { monaco } = window as unknown as { monaco: { editor: { create(element: Element, options: object): void } } }
      monaco.editor.create(view, { value: '<!DOCTYPE html>\n<html lang="en">\n', readOnly: true })
    },
    { className: FILE_VIEW.slice(1), path: ATTR.path, commit: ATTR.commit, head: HEAD },
  )
  const view = page.locator(FILE_VIEW)
  await expect(view.locator('.view-line')).toHaveCount(3)
  await clickLine(view, 2)
  await expect(note(page)).toHaveText(/^This PR\s*copilot, .* · feat: add responsive modern webpage/)
  await clickLine(view, 3)
  await expect(note(page)).toHaveText(/^This PR/)
})

test('says when blame cannot be loaded, and tries again', async ({ context, page }) => {
  let broken = true
  await context.route(/_apis\/Contribution\/HierarchyQuery\/project/, (route) =>
    broken && route.request().postData()?.includes('annotate-git-diffs')
      ? route.fulfill({ status: 400, json: { message: 'The history service is busy' } })
      : route.fallback(),
  )
  await openFile(page, '/README.md')
  await clickLine(side(page, 'modified'), 1)
  await expect(note(page)).toHaveText('Could not load blame. The history service is busy. Click to retry.')
  broken = false
  await note(page).click()
  await expect(note(page)).toHaveText(THIS_PR_NOTE)
})

const OTHER_PR = 10291

const rawPr = (id: number, title: string, source: string) => ({
  pullRequestId: id,
  title,
  status: 'active',
  createdBy: { id: 'someone', displayName: 'Ana Ruiz' },
  sourceRefName: `refs/heads/pr-${id}`,
  targetRefName: 'refs/heads/main',
  lastMergeSourceCommit: { commitId: source },
  lastMergeTargetCommit: { commitId: MAIN },
  repository: { id: '5bf16e30-9fb4-45a3-a103-10a8f930c66c', project: { id: '5f1340e4-4ead-4d08-8846-6417a8c4050b' } },
})

const mockOpenPrs = (context: BrowserContext, prs: unknown[]) => mockJson(context, /\/pullrequests\?searchCriteria\.status=active/, { value: prs })

test('marks an added file that came from another PR, and links to that PR', async ({ context, page }) => {
  // The other PR ends at the first commit of this one, as when this branch was cut from it.
  await mockOpenPrs(context, [rawPr(LIVE.prId, 'This one', HEAD), rawPr(OTHER_PR, 'Core models', FIRST)])
  await openFile(page, '/.gitignore')
  const banner = page.locator('.azx-other-pr-note')
  // This PR's own second commit added line 6.
  await expect(banner).toHaveText(`22 lines here come from !${OTHER_PR} Core models`)
  await expect(banner.getByRole('link')).toHaveAttribute('href', `${LIVE.repo}/pullrequest/${OTHER_PR}`)
  await expect(stripes(page)).toHaveCount(22)
  await clickLine(page.locator(CODE_EDITOR), 2)
  await expect(note(page)).toHaveText(/^!10291\s*copilot, .* · feat: add responsive modern webpage/)

  await clickLine(page.locator(CODE_EDITOR), 6)
  await expect(note(page)).toHaveText(/^This PR/)

  await page.locator(`tr[${ATTR.path}="/README.md"]`).click()
  await expect(page.locator(`${CODE_EDITOR}[${ATTR.path}="/README.md"]`)).toBeVisible()
  await expect(banner).toHaveCount(0)
  await expect(note(page)).toHaveCount(0)
  await expect(stripes(page)).toHaveCount(0)
})

test('blame and the marks of other PRs turn off on their own', async ({ context, page }) => {
  await mockOpenPrs(context, [rawPr(LIVE.prId, 'This one', HEAD), rawPr(OTHER_PR, 'Core models', FIRST)])
  await openFile(page, '/.gitignore')
  const banner = page.locator('.azx-other-pr-note')
  await expect(stripes(page)).toHaveCount(22)
  await clickLine(page.locator(CODE_EDITOR), 2)
  await expect(note(page)).toBeVisible()

  await saveSettings(context, { blame: false })
  await expect(note(page)).toHaveCount(0)
  await clickLine(page.locator(CODE_EDITOR), 2)
  await page.waitForTimeout(500)
  await expect(note(page)).toHaveCount(0)
  await expect(banner).toBeVisible()

  await saveSettings(context, { blame: true, otherPrChanges: false })
  await expect(stripes(page)).toHaveCount(0)
  await expect(banner).toHaveCount(0)
  await clickLine(page.locator(CODE_EDITOR), 2)
  await expect(note(page)).toHaveText(/^!10291/)
})

test('marks only the lines from the other PR in a mixed file', async ({ context, page }) => {
  // This PR gets one more commit on top, a merge of the other PR that also edits the README.
  const merge = 'a'.repeat(40)
  const commit = (id: string) => ({ commitId: id, comment: id, author: { name: 'Ana Ruiz', date: '2026-12-11T10:00:00Z' } })
  await mockOpenPrs(context, [rawPr(LIVE.prId, 'This one', merge), rawPr(OTHER_PR, 'Core models', HEAD)])
  await mockJson(context, new RegExp(`/pullRequests/${LIVE.prId}\\?api-version`), rawPr(LIVE.prId, 'This one', merge))
  await mockJson(context, new RegExp(`/commits\\?.*compareVersion\\.version=${merge}`), ({ url }: Captured) => ({
    value: url.includes('firstParent') ? [commit(merge)] : [commit(merge), commit(HEAD), commit(FIRST)],
  }))
  await mockJson(context, new RegExp(`/diffs/commits\\?.*targetVersion=${merge}`), {
    commonCommit: MAIN,
    changes: [{ changeType: 'edit', item: { path: '/README.md', objectId: 'edited-in-the-merge' } }],
  })
  await openFile(page, '/README.md')
  await expect(page.locator('.azx-other-pr-note')).toHaveText(`158 lines here come from !${OTHER_PR} Core models`)
  const marked = (line: number) =>
    side(page, 'modified')
      .locator('.margin-view-overlays > div', { has: page.locator(`.line-numbers:text-is("${line}")`) })
      .locator('.azx-other-pr-line')
  await expect(marked(1)).toBeVisible()
  await clickLine(side(page, 'modified'), 1)
  await expect(note(page)).toHaveText(/^!10291\s*copilot/)
  await page.keyboard.press('Meta+ArrowDown')
  await expect(marked(152)).toBeVisible()
  await expect(marked(153)).toHaveCount(0)
})

test('reads the commits of an open PR once, and again when its branch moves', async ({ context, page }) => {
  const prs = [rawPr(LIVE.prId, 'This one', HEAD), rawPr(OTHER_PR, 'Core models', FIRST)]
  await mockOpenPrs(context, prs)
  let reads = 0
  await context.route(new RegExp(`/commits\\?.*compareVersion\\.version=(${FIRST}|${MAIN})`), async (route) => {
    reads++
    await route.fallback()
  })
  const tag = page.getByRole('region', { name: 'Merge order' })
  await page.goto(PR_PAGE)
  await expect(tag).toContainText('Core models')
  expect(reads).toBe(2)
  await page.reload()
  await expect(tag).toContainText('Core models')
  expect(reads).toBe(2)
  prs[1] = rawPr(OTHER_PR, 'Core models', MAIN)
  await mockOpenPrs(context, prs)
  await page.reload()
  await expect.poll(() => reads).toBe(4)
})

test('answers a click at once while it still reads the commits of 100 open PRs', async ({ context, page }) => {
  const others = Array.from({ length: 99 }, (_, index) => rawPr(1000 + index, `Other ${index}`, String(index).padStart(40, '0')))
  await mockOpenPrs(context, [rawPr(LIVE.prId, 'This one', HEAD), ...others])
  let waiting = 0
  await context.route(/\/commits\?.*compareVersion\.version=0/, async (route) => {
    waiting++
    await new Promise((resolve) => setTimeout(resolve, 400))
    waiting--
    await route.fulfill({ json: { value: [] } })
  })
  await openFile(page, '/README.md')
  expect(waiting).toBeGreaterThan(0)
  const start = Date.now()
  await clickLine(side(page, 'modified'), 1)
  await expect(note(page)).toContainText('copilot, ')
  expect(Date.now() - start).toBeLessThan(2500)
  expect(waiting).toBeGreaterThan(0)
})
