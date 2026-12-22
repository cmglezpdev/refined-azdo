import type { BrowserContext, Page } from '@playwright/test'
import { FEATURE_GROUPS } from '../src/app/features'
import { DEFAULT_PROMPTS } from '../src/domain/prompts'
import { STATUSES } from '../src/domain/prStatus'
import { expect, savedTokens, test } from './harness'

async function openSettings(context: BrowserContext, page: Page) {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'))
  await page.goto(new URL('/options.html', worker.url()).href)
  await expect(page.getByRole('heading', { name: 'Refined AzDO' })).toBeVisible()
}

const saved = (page: Page) => expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible()
const prompt = (page: Page, name: string) => page.getByRole('article', { name, exact: true })
const feature = (page: Page, label: string) => page.getByRole('checkbox', { name: new RegExp(`^${label}`) })
const promptText = (page: Page, name: string) => prompt(page, name).getByRole('textbox', { name: 'Prompt' })

test('every setting shows its default, and a change is still there after a reload', async ({ context, page }) => {
  await openSettings(context, page)
  const bots = page.getByLabel('Bot names')
  await expect(bots).toHaveValue('Cursor')
  await expect(page.getByRole('radio', { name: 'Only on my pull requests' })).toBeChecked()
  await expect(page.getByLabel('Test files')).toHaveValue(/\*\*\/\*\.test\.\*/)

  await bots.click()
  await page.keyboard.press('End')
  await page.keyboard.type('\nReview Bot \n')
  await expect(bots).toHaveValue('Cursor\nReview Bot \n')
  await page.getByRole('radio', { name: 'Off' }).check()
  await page.getByLabel('Test files').fill('**/*.check.ts')
  await saved(page)

  await page.reload()
  await expect(bots).toHaveValue('Cursor\nReview Bot')
  await expect(page.getByRole('radio', { name: 'Off' })).toBeChecked()
  await expect(page.getByLabel('Test files')).toHaveValue('**/*.check.ts')
  await page.getByRole('button', { name: 'Reset to defaults' }).click()
  await expect(page.getByLabel('Test files')).toHaveValue(/\*\*\/tests\/\*\*/)
})

test('every feature has a switch that is on, and one turned off is still off after a reload', async ({ context, page }) => {
  await openSettings(context, page)
  const labels = FEATURE_GROUPS.flatMap(({ features }) => features.map(({ label }) => label))
  await expect(page.getByRole('checkbox')).toHaveCount(labels.length + STATUSES.length)
  for (const label of labels) await expect(feature(page, label)).toBeChecked()

  await feature(page, 'Merge order').uncheck()
  await saved(page)
  await page.reload()
  await expect(feature(page, 'Merge order')).not.toBeChecked()
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(labels.length + STATUSES.length - 1)
})

test('a setting that needs a feature shows only while that feature is on', async ({ context, page }) => {
  await openSettings(context, page)
  const preview = feature(page, 'Comment preview')
  await feature(page, 'Open comments by author').uncheck()
  await expect(preview).toHaveCount(0)
  await feature(page, 'Open comments by author').check()
  await expect(preview).toBeChecked()

  await feature(page, 'Hide tests').uncheck()
  await expect(page.getByLabel('Test files')).toHaveCount(0)
  await feature(page, 'Hide tests').check()
  await expect(page.getByLabel('Test files')).toHaveValue(/\*\*\/\*\.test\.\*/)

  const statuses = page.getByRole('group', { name: 'Statuses to show' })
  await expect(statuses.getByRole('checkbox', { checked: true })).toHaveCount(STATUSES.length)
  await statuses.getByRole('checkbox', { name: 'Build expired' }).uncheck()
  await saved(page)
  await page.reload()
  await expect(statuses.getByRole('checkbox', { name: 'Build expired' })).not.toBeChecked()
  await feature(page, 'Status').uncheck()
  await expect(statuses).toHaveCount(0)
})

test('prompts can be added, filled with values, removed and reset', async ({ context, page }) => {
  await openSettings(context, page)
  const last = DEFAULT_PROMPTS.at(-1)!
  await prompt(page, last.label).getByRole('button', { name: 'title' }).click()
  await expect(promptText(page, last.label)).toHaveValue(`${last.template}{{title}}`)

  await page.getByRole('button', { name: 'Add prompt' }).click()
  await prompt(page, 'New prompt').getByRole('textbox', { name: 'Name' }).fill('Explain')
  const added = prompt(page, 'Explain')
  await expect(added.getByRole('group', { name: 'Insert a value' }).getByRole('button')).toHaveText([
    'prId',
    'prUrl',
    'title',
    'sourceBranch',
    'targetBranch',
    'comment',
  ])
  await promptText(page, 'Explain').fill('Explain this: ')
  await added.getByRole('button', { name: 'comment' }).click()
  await page.keyboard.type(' Thanks.')
  await expect(promptText(page, 'Explain')).toHaveValue('Explain this: {{comment}} Thanks.')

  await added.getByLabel('Used for').selectOption('A failing build')
  await expect(added.getByRole('button', { name: 'failures' })).toBeVisible()
  await expect(added.getByText('{{comment}} will stay as plain text here')).toBeVisible()
  await saved(page)
  await page.reload()
  await expect(promptText(page, 'Explain')).toHaveValue('Explain this: {{comment}} Thanks.')
  await expect(added.getByLabel('Used for')).toHaveValue('failing-build')

  const first = DEFAULT_PROMPTS[0]!
  await prompt(page, first.label).getByRole('button', { name: 'Remove' }).click()
  await expect(prompt(page, first.label)).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('article').first()).toHaveAccessibleName(first.label)

  await page.getByRole('button', { name: 'Reset to defaults' }).click()
  await expect(page.getByRole('article')).toHaveCount(DEFAULT_PROMPTS.length)
  await expect(added).toHaveCount(0)
})

test('a prompt far over 8 KB survives, and gets shorter again', async ({ context, page }) => {
  const long = `<b>"quoted" \\ back\\slash</b> 🚀 revisión ${'<tag attr="x">\n'.repeat(1500)}end`
  const name = DEFAULT_PROMPTS[1]!.label
  await openSettings(context, page)
  await promptText(page, name).fill(long)
  await saved(page)
  await page.reload()
  await expect(promptText(page, name)).toHaveValue(long)

  await promptText(page, name).fill('short')
  await saved(page)
  await page.reload()
  await expect(promptText(page, name)).toHaveValue('short')
  await expect(page.getByRole('article')).toHaveCount(DEFAULT_PROMPTS.length)
})

test('a prompt that does not fit at all says so and keeps the text', async ({ context, page }) => {
  const name = DEFAULT_PROMPTS[1]!.label
  await openSettings(context, page)
  await promptText(page, name).fill('x'.repeat(120_000))
  await expect(page.getByRole('status').filter({ hasText: /^Not saved\. .*quota/i })).toBeVisible()
  await expect(promptText(page, name)).toHaveValue(/^x{120000}$/)
  await promptText(page, name).fill('fits')
  await saved(page)
})

test('fast typing is never lost, and stays under the write limit', async ({ context, page }) => {
  await openSettings(context, page)
  const name = DEFAULT_PROMPTS[0]!.label
  const text = 'Find the root cause first. '.repeat(8)
  await promptText(page, name).fill('')
  await page.evaluate(() => {
    const seen = window as unknown as { writes: number; chrome: { storage: { sync: { onChanged: { addListener(run: () => void): void } } } } }
    seen.writes = 0
    seen.chrome.storage.sync.onChanged.addListener(() => seen.writes++)
  })
  await promptText(page, name).pressSequentially(text, { delay: 15 })
  await expect(promptText(page, name)).toHaveValue(text)
  await saved(page)
  expect(await page.evaluate(() => (window as unknown as { writes: number }).writes)).toBeLessThan(5)

  await promptText(page, name).press('End')
  await page.keyboard.type('Last words')
  await page.reload()
  await expect(promptText(page, name)).toHaveValue(`${text}Last words`)
})

test('two settings pages changing different settings keep both changes', async ({ context, page }) => {
  await openSettings(context, page)
  const other = await context.newPage()
  await openSettings(context, other)
  await page.getByLabel('Bot names').fill('Cursor\nCodeRabbit')
  await other.getByRole('radio', { name: 'Off' }).check()
  await saved(page)
  await saved(other)
  await expect(page.getByRole('radio', { name: 'Off' })).toBeChecked()
  await expect(other.getByLabel('Bot names')).toHaveValue('Cursor\nCodeRabbit')
})

test('a token is checked with Azure DevOps before it is saved, and a turned-down one is not saved', async ({ context, page }) => {
  const accepted = ['good', 'newer', 'no-code']
  const sent: (string | undefined)[] = []
  await context.route(/consultations(?:\.visualstudio\.com)?\/_apis\/connectionData/i, (route) => {
    const authorization = route.request().headers()['authorization']
    sent.push(authorization)
    const ok = accepted.some((token) => authorization === `Basic ${btoa(`:${token}`)}`)
    return ok
      ? route.fulfill({ json: { authenticatedUser: { id: 'ana', providerDisplayName: 'Ana Pérez', descriptor: 'aad.ana' } } })
      : route.fulfill({ status: 401, json: { message: 'TF400813' } })
  })
  await context.route(/consultations(?:\.visualstudio\.com)?\/_apis\/git\/repositories\?/i, (route) =>
    route.request().headers()['authorization'] === `Basic ${btoa(':no-code')}`
      ? route.fulfill({ status: 401, json: { message: 'TF400813' } })
      : route.fulfill({ json: { value: [] } }),
  )
  await openSettings(context, page)
  const status = page.getByRole('status').filter({ hasText: /token|Works/ })
  const saved = page.getByRole('list', { name: 'Saved tokens' }).getByRole('listitem')

  await page.getByLabel('Organization URL').fill('dev.azure.com/consultations/hue_out_there')
  await expect(page.getByRole('link', { name: 'Create a token in consultations' })).toHaveAttribute(
    'href',
    'https://dev.azure.com/consultations/_usersSettings/tokens',
  )
  await page.getByLabel('Token', { exact: true }).fill('expired')
  await page.getByRole('button', { name: 'Check and save' }).click()
  await expect(status).toHaveText(/^consultations turned down this token\..*Nothing was saved\.$/)
  expect(sent).toEqual([`Basic ${btoa(':expired')}`])
  expect(await savedTokens(context)).toEqual({})
  await expect(saved).toHaveCount(0)

  await page.getByLabel('Token', { exact: true }).fill('no-code')
  await page.getByRole('button', { name: 'Check and save' }).click()
  await expect(status).toHaveText(/^This token cannot read pull requests\..*Code \(Read\).*Nothing was saved\.$/)
  expect(await savedTokens(context)).toEqual({})

  await page.getByLabel('Token', { exact: true }).fill('good')
  await page.getByRole('button', { name: 'Check and save' }).click()
  await expect(status).toHaveText('Works, signed in as Ana Pérez')
  await expect(page.getByLabel('Token', { exact: true })).toHaveValue('')
  await expect(saved).toHaveText([/^consultationsAna Pérez · added /])
  expect(await savedTokens(context)).toMatchObject({ consultations: { token: 'good', account: 'Ana Pérez' } })
  // Content scripts can read this one.
  const worker = context.serviceWorkers()[0]!
  expect(JSON.stringify(await worker.evaluate(() => (globalThis as any).chrome.storage.local.get(null)))).not.toContain('good')

  await page.getByLabel('Organization URL').fill('https://Consultations.visualstudio.com')
  await page.getByLabel('Token', { exact: true }).fill('newer')
  await page.getByRole('button', { name: 'Check and save' }).click()
  await expect(status).toHaveText('Works, signed in as Ana Pérez')
  expect(await savedTokens(context)).toMatchObject({ consultations: { token: 'newer' } })
  await page.reload()
  await expect(saved).toHaveCount(1)

  await saved.getByRole('button', { name: 'Remove' }).click()
  await expect(saved).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(saved).toHaveText([/^consultationsAna Pérez/])
  expect(await savedTokens(context)).toMatchObject({ consultations: { token: 'newer' } })
})
