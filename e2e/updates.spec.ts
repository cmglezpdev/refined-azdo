import type { BrowserContext, Page, Worker } from '@playwright/test'
import { GITHUB_REPO } from '../src/constants'
import { expect, LIVE, saveSettings, test } from './harness'

const LATEST = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`
const releaseUrl = (version: string) => `https://github.com/${GITHUB_REPO}/releases/tag/v${version}`

const serviceWorker = async (context: BrowserContext) => context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'))

/** Fails the test on any error that the service worker logs from here on. */
function watchErrors(worker: Worker) {
  const errors: string[] = []
  worker.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  return () => expect(errors).toEqual([])
}

const remember = (worker: Worker, version: string) =>
  worker.evaluate((release) => (globalThis as any).chrome.storage.local.set({ latestRelease: release }), { version, url: releaseUrl(version) })

const badge = (worker: Worker) => expect.poll(() => worker.evaluate(() => (globalThis as any).chrome.action.getBadgeText({}) as Promise<string>))
const title = (worker: Worker) => expect.poll(() => worker.evaluate(() => (globalThis as any).chrome.action.getTitle({}) as Promise<string>))

async function openSettings(worker: Worker, page: Page) {
  await page.goto(new URL('/options.html', worker.url()).href)
  await expect(page.getByRole('heading', { name: 'Refined AzDO' })).toBeVisible()
}

const banner = (page: Page) => page.getByRole('region', { name: /^Version .* is out$/ })
const checkButton = (page: Page) => page.getByRole('button', { name: 'Check for updates' })

test('a newer release marks the icon and shows how to update, until the check is turned off', async ({ context, page }) => {
  const worker = await serviceWorker(context)
  const noErrors = watchErrors(worker)
  const installed = await worker.evaluate(() => (globalThis as any).chrome.runtime.getManifest().version as string)
  await remember(worker, '99.0.0')
  await badge(worker).toBe('NEW')
  await title(worker).toBe('Refined AzDO: version 99.0.0 is out')

  await openSettings(worker, page)
  await expect(page.getByText(`Version ${installed} from GitHub`, { exact: true })).toBeVisible()
  await expect(banner(page).getByRole('heading')).toHaveText('Version 99.0.0 is out')
  await expect(banner(page)).toContainText(`You have version ${installed}.`)
  await expect(banner(page).getByRole('link', { name: "What's new" })).toHaveAttribute('href', releaseUrl('99.0.0'))
  await expect(banner(page).getByRole('button', { name: 'Reload the extension' })).toBeVisible()

  await page.getByRole('checkbox', { name: /^New versions/ }).uncheck()
  await expect(banner(page)).toHaveCount(0)
  await expect(checkButton(page)).toHaveCount(0)
  await badge(worker).toBe('')
  await title(worker).toBe('Refined AzDO settings')

  await page.getByRole('checkbox', { name: /^New versions/ }).check()
  await expect(banner(page)).toBeVisible()
  await badge(worker).toBe('NEW')
  noErrors()
})

test('a release that is not newer than this one shows nothing', async ({ context, page }) => {
  const worker = await serviceWorker(context)
  const installed = await worker.evaluate(() => (globalThis as any).chrome.runtime.getManifest().version as string)
  await remember(worker, '99.0.0')
  await badge(worker).toBe('NEW')
  await remember(worker, installed)
  await badge(worker).toBe('')
  await openSettings(worker, page)
  await expect(page.getByText(`Version ${installed} from GitHub`, { exact: true })).toBeVisible()
  await expect(banner(page)).toHaveCount(0)
})

test('the check reads the latest release from GitHub, and a failed answer keeps the last one', async ({ context }) => {
  const worker = await serviceWorker(context)
  const noErrors = watchErrors(worker)
  let answer: { status: number; json: unknown } = { status: 200, json: { tag_name: 'v99.1.0', html_url: releaseUrl('99.1.0'), body: 'Notes' } }
  let calls = 0
  await context.route(LATEST, (route) => {
    calls++
    return route.fulfill({ status: answer.status, json: answer.json })
  })
  // Turning the check on asks at once.
  await saveSettings(context, { updateCheck: false })
  await badge(worker).toBe('')
  await saveSettings(context, { updateCheck: true })
  await badge(worker).toBe('NEW')
  await title(worker).toBe('Refined AzDO: version 99.1.0 is out')
  const stored = () => worker.evaluate(() => (globalThis as any).chrome.storage.local.get('latestRelease').then((all: any) => all.latestRelease))
  expect(await stored()).toEqual({ version: '99.1.0', url: releaseUrl('99.1.0') })

  answer = { status: 403, json: { message: 'API rate limit exceeded' } }
  const before = calls
  await saveSettings(context, { updateCheck: false })
  await saveSettings(context, { updateCheck: true })
  await expect.poll(() => calls).toBeGreaterThan(before)
  expect(await stored()).toEqual({ version: '99.1.0', url: releaseUrl('99.1.0') })
  await badge(worker).toBe('NEW')
  noErrors()
})

test('the settings page asks GitHub when it opens and on a click, and says when it last got an answer', async ({ context, page }) => {
  const worker = await serviceWorker(context)
  const installed = await worker.evaluate(() => (globalThis as any).chrome.runtime.getManifest().version as string)
  let answer: { status: number; json: unknown } = { status: 200, json: { tag_name: `v${installed}`, html_url: releaseUrl(installed) } }
  await context.route(LATEST, (route) => route.fulfill(answer))

  await openSettings(worker, page)
  await expect(page.getByText('You have the latest version. Last checked just now', { exact: true })).toBeVisible()
  await expect(banner(page)).toHaveCount(0)

  answer = { status: 200, json: { tag_name: 'v99.2.0', html_url: releaseUrl('99.2.0') } }
  await checkButton(page).click()
  await expect(banner(page).getByRole('heading')).toHaveText('Version 99.2.0 is out')
  await badge(worker).toBe('NEW')

  answer = { status: 500, json: {} }
  await checkButton(page).click()
  await expect(page.getByText('Could not reach GitHub. Last checked just now', { exact: true })).toBeVisible()
  await expect(banner(page).getByRole('heading')).toHaveText('Version 99.2.0 is out')
})

test('a copy from the store asks the browser, and offers to install the version it downloaded', async ({ context, page }) => {
  const worker = await serviceWorker(context)
  const installed = await worker.evaluate(() => (globalThis as any).chrome.runtime.getManifest().version as string)
  // Only the settings page acts as a store copy. The browser adds `update_url` to what it installed from a store.
  await page.addInitScript(() => {
    const runtime = (globalThis as any).chrome.runtime
    const manifest = runtime.getManifest()
    runtime.getManifest = () => ({ ...manifest, update_url: 'https://clients2.google.com/service/update2/crx' })
    runtime.requestUpdateCheck = async () => ({ status: 'no_update' })
  })
  await openSettings(worker, page)
  await expect(page.getByText(`Version ${installed} from the Chrome Web Store`, { exact: true })).toBeVisible()
  await expect(page.getByText('You have the latest version. Last checked just now', { exact: true })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: /^New versions/ })).toHaveCount(0)

  await worker.evaluate(() => (globalThis as any).chrome.storage.local.set({ readyUpdate: '99.3.0' }))
  const ready = page.getByRole('region', { name: 'Version 99.3.0 is ready' })
  await expect(ready).toContainText(`You have version ${installed}.`)
  await expect(ready.getByRole('button', { name: 'Install now' })).toBeVisible()

  await worker.evaluate((version) => (globalThis as any).chrome.storage.local.set({ readyUpdate: version }), installed)
  await expect(ready).toHaveCount(0)
})

test('the settings page lists what each version brought, with the installed one open', async ({ context, page }) => {
  const worker = await serviceWorker(context)
  const installed = await worker.evaluate(() => (globalThis as any).chrome.runtime.getManifest().version as string)
  await openSettings(worker, page)
  const versions = page.getByRole('region', { name: "What's new" }).getByRole('group')
  await expect(versions.first()).toContainText(`Version ${installed}`)
  await expect(versions.first().getByRole('listitem').first()).toBeVisible()
  const older = versions.nth(1)
  await expect(older.getByRole('listitem').first()).toBeHidden()
  await older.getByText(/^Version /).click()
  await expect(older.getByRole('listitem').first()).toBeVisible()
})

test('after an update, Azure DevOps says so once, and opens the notes of the new version', async ({ context, page }) => {
  const worker = await serviceWorker(context)
  const installed = await worker.evaluate(() => (globalThis as any).chrome.runtime.getManifest().version as string)
  const lastSeen = () => worker.evaluate(() => (globalThis as any).chrome.storage.local.get('lastSeenVersion').then((all: any) => all.lastSeenVersion))
  // A new install has nothing to tell.
  await expect.poll(lastSeen).toBe(installed)

  await worker.evaluate(() => (globalThis as any).chrome.storage.local.set({ lastSeenVersion: '0.1.0' }))
  await page.goto(`${LIVE.repo}/pullrequest/${LIVE.prId}`)
  const toast = page.locator('.azx-toast').filter({ hasText: `Refined AzDO updated to ${installed}` })
  await expect(toast).toBeVisible()
  expect(await lastSeen()).toBe(installed)

  const opened = context.waitForEvent('page')
  await toast.getByRole('button', { name: "See what's new" }).click()
  const settings = await opened
  await expect(settings.getByRole('region', { name: "What's new" })).toBeInViewport()
  await expect(settings.getByRole('region', { name: "What's new" }).getByRole('group').first()).toContainText(`Version ${installed}`)
})

test('a copy from GitHub has an orange icon, until the setting turns it off', async ({ context, page }) => {
  const worker = await serviceWorker(context)
  const noErrors = watchErrors(worker)
  // The browser has no call that reads the icon back, so this keeps the last one set.
  await worker.evaluate(() => {
    const action = (globalThis as any).chrome.action
    const setIcon = action.setIcon.bind(action)
    action.setIcon = (details: { path: Record<number, string> }) => {
      ;(globalThis as any).lastIcon = details.path[16]
      return setIcon(details)
    }
  })
  const icon = () => expect.poll(() => worker.evaluate(() => (globalThis as any).lastIcon as string | undefined))

  await openSettings(worker, page)
  await expect(page.getByRole('link', { name: 'GitHub' })).toHaveAttribute('href', `https://github.com/${GITHUB_REPO}/releases`)
  const orange = page.getByRole('checkbox', { name: /^Orange icon/ })
  await expect(orange).toBeChecked()
  await orange.uncheck()
  await icon().toBe('/icon-16.png')
  await orange.check()
  await icon().toBe('/icon-dev-16.png')
  noErrors()
})
