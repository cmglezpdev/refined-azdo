import type { BrowserContext, Page } from '@playwright/test'
import { expect, LIST_USER, LIVE, mockPrList, rawThread, saveSettings, test, type ListedPr } from './harness'

const list = (tab: string) => `${LIVE.repo}/pullrequests?_a=${tab}`
const others = () => [rawThread('Ana Ruiz', 'Rename this')]
const myNote = () => [rawThread(LIST_USER, 'Wait for the core PR')]

/** Each differs from the next in what the filters look at. */
const MINE: ListedPr[] = [
  { id: 109, updatedDaysAgo: 0, tags: ['3.10.0', 'hotfix'], threads: others() },
  { id: 108, updatedDaysAgo: 2, tags: ['3.4.0'], conflicts: true },
  { id: 107, updatedDaysAgo: 5, tags: ['hotfix'], threads: myNote() },
  { id: 106, updatedDaysAgo: 20, conflicts: true, threads: others() },
  { id: 105, updatedDaysAgo: 40, threads: [rawThread('Ana Ruiz', 'Done', { status: 'fixed' })] },
]
/** I wait for the author of 58, but it has no open comment, so it is on Active. */
const ASSIGNED: ListedPr[] = [
  { id: 59, author: 'Ana Ruiz', vote: 0, updatedDaysAgo: 1, conflicts: true },
  { id: 58, author: 'Ana Ruiz', vote: -5, updatedDaysAgo: 1 },
]
/** My vote on each, and the comments that decide where a wait for the author goes. */
const REVIEWS: ListedPr[] = [
  { id: 59, author: 'Ana Ruiz', vote: 0 },
  { id: 58, author: 'Ana Ruiz', vote: -5, threads: [rawThread(LIST_USER, 'Rename this')] },
  { id: 57, author: 'Ana Ruiz', vote: -5, threads: [rawThread(LIST_USER, 'Rename this', { status: 'fixed' })], conflicts: true },
  { id: 56, author: 'Ana Ruiz', vote: -5, threads: [rawThread('Cursor', 'Cursor Bugbot has reviewed your changes and found no new issues.')] },
  { id: 55, author: 'Ana Ruiz', vote: 10, conflicts: true },
  { id: 54, author: 'Ana Ruiz', vote: 5 },
  { id: 53, author: 'Ana Ruiz', vote: -10 },
]

const section = (page: Page, title: string) => page.locator('.repos-pr-section-card').filter({ has: page.getByRole('heading', { name: title }) })
const shown = (page: Page) =>
  page.locator('.repos-pr-list [role=row][href*="/pullrequest/"]:visible').evaluateAll((rows) => rows.map((row) => Number(row.getAttribute('href')!.split('/').pop())))
const expectShown = (page: Page, prIds: number[]) => expect.poll(() => shown(page)).toEqual(prIds)

const bar = (page: Page) => page.getByRole('toolbar', { name: 'Filter bar' })
const field = (page: Page, name: string) => bar(page).getByRole('button', { name: new RegExp(`^${name}`) })
const option = (page: Page, name: string) => page.getByRole('menuitemcheckbox', { name, exact: true })
const status = (page: Page) => bar(page).getByRole('status')
const toggleBar = (page: Page) => page.locator('#__bolt-filter').click()

async function pick(page: Page, name: string, choice: string) {
  await field(page, name).click()
  await option(page, choice).click()
}

async function openMine(context: BrowserContext, page: Page) {
  await mockPrList(context, { mine: MINE, assigned: ASSIGNED })
  await page.goto(list('mine'))
  await expectShown(page, [109, 108, 107, 106, 105, 59, 58])
}

test('each filter narrows the list, and together they narrow it more', async ({ context, page }) => {
  await openMine(context, page)
  await toggleBar(page)
  await expect(status(page)).toBeEmpty()

  await field(page, 'Tags').click()
  await expect(page.getByRole('menuitemcheckbox')).toHaveText(['3.4.0', '3.10.0', 'hotfix'])
  await option(page, '3.4.0').click()
  await expectShown(page, [108])
  await expect(status(page)).toHaveText('1 of 7')
  await option(page, 'hotfix').click()
  await expectShown(page, [109, 108, 107])
  await expect(field(page, 'Tags')).toHaveText('3.4.0, hotfix')
  await page.getByRole('menuitem', { name: 'Clear selection' }).click()
  await expectShown(page, [109, 108, 107, 106, 105, 59, 58])
  await expect(field(page, 'Tags')).toHaveText('Tags')

  // Azure DevOps counts my note on 107 as an open comment. It is not from someone else.
  await pick(page, 'Comments', 'Open comments from others')
  await expectShown(page, [109, 106])
  await pick(page, 'Comments', 'No open comments from others')
  await expectShown(page, [108, 107, 105, 59, 58])

  await pick(page, 'Conflicts', 'No conflicts')
  await expectShown(page, [107, 105, 58])
  await pick(page, 'Updated', 'Last 7 days')
  await expectShown(page, [107, 58])
  await pick(page, 'Updated', 'More than 30 days ago')
  await expectShown(page, [105])
  await expect(status(page)).toHaveText('1 of 7')
  await expect(field(page, 'Updated')).toHaveAccessibleName('Updated: More than 30 days ago')
})

test('my own section has tabs that count the open comments and the conflicts', async ({ context, page }) => {
  await openMine(context, page)
  const tabs = section(page, 'Created by me').getByRole('tab')
  await expect(tabs).toHaveText(['All5', 'Open comments2', 'Conflicts2'])
  await expect(section(page, 'Assigned to me').getByRole('tab')).toHaveText(['Active2'])

  await tabs.nth(1).click()
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true')
  await expectShown(page, [109, 106, 59, 58])
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expectShown(page, [108, 106, 59, 58])

  // The counts follow the filter bar. A tab that it empties goes away, and the section shows the rest.
  await toggleBar(page)
  await pick(page, 'Tags', 'hotfix')
  await page.keyboard.press('Escape')
  await expect(tabs).toHaveText(['All2', 'Open comments1'])
  await expectShown(page, [109, 107])
  await field(page, 'Tags').click()
  await option(page, 'hotfix').click()
  await option(page, '3.4.0').click()
  await expect(tabs).toHaveText(['All1', 'Conflicts1'])
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true')
})

test('a section with nothing to tell apart has no tabs', async ({ context, page }) => {
  await mockPrList(context, { mine: [{ id: 109 }, { id: 108, threads: myNote() }], assigned: ASSIGNED })
  await page.goto(list('mine'))
  await expect(page.getByRole('button', { name: 'Open comments: Your notes 1' })).toBeVisible()
  await expect(section(page, 'Assigned to me').getByRole('tab')).toHaveText(['Active2'])
  await expect(section(page, 'Created by me').getByRole('tab')).toHaveCount(0)
})

test('the filter and the tab survive opening a PR and a reload, and the X clears the filter', async ({ context, page }) => {
  await openMine(context, page)
  await toggleBar(page)
  await pick(page, 'Updated', 'Last 30 days')
  await section(page, 'Created by me').getByRole('tab', { name: /^Conflicts/ }).click()
  await expectShown(page, [108, 106, 59, 58])

  await page.locator('.repos-pr-list [role=row]:visible').first().click()
  await expect(page).toHaveURL(/pullrequest\/108/)
  await page.goBack()
  await expect(field(page, 'Updated')).toHaveText('Last 30 days')
  await expectShown(page, [108, 106, 59, 58])
  await page.reload()
  await expect(field(page, 'Updated')).toHaveText('Last 30 days')
  await expectShown(page, [108, 106, 59, 58])

  // A closed bar filters nothing, and stays closed.
  await toggleBar(page)
  await expect(bar(page)).toHaveCount(0)
  await section(page, 'Created by me').getByRole('tab', { name: 'All' }).click()
  await expectShown(page, [109, 108, 107, 106, 105, 59, 58])
  await toggleBar(page)
  await expectShown(page, [109, 108, 107, 106, 59, 58])

  await bar(page).getByRole('button', { name: 'Clear and dismiss filters' }).click()
  await expectShown(page, [109, 108, 107, 106, 105, 59, 58])
  await toggleBar(page)
  await expect(field(page, 'Updated')).toHaveText('Updated')
  await expect(status(page)).toBeEmpty()
})

test('Assigned to me keeps on Waiting for author only the PRs with an open comment, and the setting brings back the native tabs', async ({ context, page }) => {
  await mockPrList(context, { assigned: REVIEWS })
  await page.goto(list('mine'))
  const tabs = section(page, 'Assigned to me').getByRole('tab')
  await expect(tabs).toHaveText(['Active3', 'Waiting for author1', 'Reviewed3'])
  await expectShown(page, [59, 57, 56])

  await tabs.nth(1).hover()
  await expect(page.getByRole('tooltip')).toHaveText(/^You voted Waiting for author and a comment is still open/)
  await expect(tabs.nth(1)).toHaveAccessibleDescription(/^You voted Waiting for author/)
  await tabs.nth(1).click()
  await expectShown(page, [58])
  await tabs.nth(2).click()
  await expectShown(page, [55, 54, 53])
  await page.reload()
  await expect(tabs.nth(2)).toHaveAttribute('aria-selected', 'true')
  await expectShown(page, [55, 54, 53])

  // The counts follow the filter bar, and a tab that it empties goes away.
  await toggleBar(page)
  await pick(page, 'Conflicts', 'Has conflicts')
  await expect(tabs).toHaveText(['Active1', 'Reviewed1'])
  await expectShown(page, [55])
  await toggleBar(page)

  await saveSettings(context, { reviewTabs: false })
  await expect(tabs).toHaveText(['Active1', 'Waiting for author3', 'Reviewed3'])
  await expectShown(page, [59])
})

test('on Mine, finds a PR far below the rows that Azure DevOps draws, and the arrow keys reach it', async ({ context, page }) => {
  const mine = Array.from({ length: 60 }, (_, index): ListedPr => ({ id: 1000 - index, conflicts: index === 3 || index === 58 }))
  await mockPrList(context, { mine })
  await page.goto(list('mine'))
  await expect(section(page, 'Created by me').getByRole('tab')).toHaveText(['All60', 'Conflicts2'])
  await toggleBar(page)
  await pick(page, 'Conflicts', 'Has conflicts')
  await expectShown(page, [997, 942])
  await expect(status(page)).toHaveText('2 of 60')

  const row = (prId: number) => page.locator(`.repos-pr-list [role=row][href$="/${prId}"]`)
  await page.locator('.repos-pr-list').focus()
  await page.keyboard.press('ArrowDown')
  await expect(row(997)).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(row(942)).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(row(997)).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(row(997)).toBeFocused()
  await row(997).getByRole('button', { name: 'Me' }).focus()
  await page.keyboard.press('ArrowDown')
  await expect(row(942)).toBeFocused()
})

test('on Active, a filter loads every open PR, and no filter loads only the first page', async ({ context, page }) => {
  const active = Array.from({ length: 220 }, (_, index): ListedPr => ({ id: 1000 - index, author: 'Ana Ruiz', conflicts: [7, 70, 215].includes(index) }))
  const pages = await mockPrList(context, { active })
  await page.goto(list('active'))
  await expect(field(page, 'Conflicts')).toBeVisible()
  await page.waitForTimeout(1500)
  expect(pages).toHaveLength(1)

  await pick(page, 'Conflicts', 'Has conflicts')
  await expectShown(page, [993, 930, 785])
  await expect(status(page)).toHaveText('3 of 220')
  expect(pages).toHaveLength(5)

  // With the filter off the list draws only what is in view again.
  await field(page, 'Conflicts').click()
  await page.getByRole('menuitem', { name: 'Clear selection' }).click()
  await expect.poll(async () => (await shown(page)).length).toBeLessThan(60)
  expect((await shown(page)).slice(0, 3)).toEqual([1000, 999, 998])
})

test('Completed and Abandoned show none of it', async ({ context, page }) => {
  await mockPrList(context, { active: MINE })
  await page.goto(list('active'))
  await pick(page, 'Conflicts', 'Has conflicts')
  await expectShown(page, [108, 106])
  for (const tab of ['completed', 'abandoned']) {
    await page.locator(`#__bolt-tab-${tab}`).click()
    await expectShown(page, [109, 108, 107, 106, 105])
    await expect(bar(page)).toBeVisible()
    await expect(field(page, 'Conflicts')).toHaveCount(0)
  }
  await page.locator('#__bolt-tab-active').click()
  await expectShown(page, [108, 106])
})

test('signed out: every open comment counts, and the native fields keep their size', async ({ page }) => {
  await page.goto(list('active'))
  await expect(page.locator('.repos-pr-list [role=row]')).toHaveCount(16)
  // At 1280 Azure DevOps has room for three of its four fields, and shows arrows to page to the last.
  for (const [width, nativeFields] of [[1500, 4], [1280, 3]] as const) {
    await page.setViewportSize({ width, height: 950 })
    await page.reload()
    await expect(field(page, 'Comments')).toBeVisible()
    await page.waitForTimeout(1000)
    await expect(bar(page).locator('.vss-FilterBar--item')).toHaveCount(nativeFields)
    const edge = (await bar(page).boundingBox())!
    for (const name of ['Tags', 'Comments', 'Conflicts', 'Updated']) {
      const box = (await field(page, name).boundingBox())!
      expect(box.width).toBeGreaterThan(150)
      expect(box.x + box.width).toBeLessThanOrEqual(edge.x + edge.width)
      expect(box.y + box.height).toBeLessThanOrEqual(edge.y + edge.height)
    }
  }
  await pick(page, 'Comments', 'Open comments from others')
  await expectShown(page, [21, 20, 19, 18, 14, 10, 7, LIVE.prId])
  await expect(status(page)).toHaveText('8 of 16')
})
