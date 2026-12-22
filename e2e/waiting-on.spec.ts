import type { BrowserContext, Page } from '@playwright/test'
import { expect, LIVE, mockJson, rawThread, savedTokens, signInAs, test } from './harness'

const PR = `${LIVE.repo}/pullrequest/${LIVE.prId}`
const AUTHOR = LIVE.authorId

const HUE = 'https://dev.azure.com/consultations/hue_out_there/_git/hue_out_there/pullrequest'
const OPEN = `${HUE}/38`
const MERGED = `${HUE}/39`
const ABANDONED = 'https://dev.azure.com/oocx/test/_git/test/pullrequest/1'

/** The open pull request, with this text and these comments. Change the object to change what the next visit gets. */
async function serve(context: BrowserContext, pr: { description?: string; status?: string; threads?: ReturnType<typeof rawThread>[] }) {
  const live = (await (await context.request.get(`${LIVE.repo.replace('_git', '_apis/git/repositories')}/pullRequests/6?api-version=7.1`)).json()) as object
  await mockJson(context, /pullRequests\/6\?/, () => {
    const { threads, ...fields } = pr
    return { ...live, description: '', ...fields }
  })
  await mockJson(context, /pullRequests\/6\/threads/, () => ({ value: pr.threads ?? [] }))
}

async function signOutOfConsultations(context: BrowserContext): Promise<() => Promise<void>> {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'))
  await worker.evaluate(() => {
    const scope = globalThis as any
    scope.realFetch = scope.fetch
    scope.fetch = (url: string, init: unknown) =>
      url.startsWith('https://consultations.') ? Promise.resolve(Response.json({ message: 'TF400813' }, { status: 401 })) : scope.realFetch(url, init)
  })
  return () => worker.evaluate(() => void ((globalThis as any).fetch = (globalThis as any).realFetch))
}

interface WorkerCall {
  url: string
  authorization: string | undefined
  credentials: string | undefined
}

/**
 * Saves `token` for consultations, as the settings page does, and makes the organization answer only that token:
 * the user's sign-in there has expired. Returns the calls that the service worker made to it.
 */
async function signInWithToken(context: BrowserContext, token: string, { accepted }: { accepted: boolean }) {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'))
  await worker.evaluate(
    ([token, accepted]) => {
      const scope = globalThis as any
      scope.calls = []
      scope.realFetch ??= scope.fetch
      scope.fetch = (url: string, init: { headers: Record<string, string>; credentials: string }) => {
        if (!url.startsWith('https://consultations.')) return scope.realFetch(url, init)
        const { authorization } = init.headers
        scope.calls.push({ url, authorization, credentials: init.credentials })
        return accepted && authorization === `Basic ${btoa(`:${token}`)}`
          ? scope.realFetch(url)
          : Promise.resolve(Response.json({ message: 'TF400813' }, { status: 401 }))
      }
    },
    [token, accepted] as const,
  )
  await savedTokens(context, { org: 'consultations', token })
  return () => worker.evaluate(() => (globalThis as any).calls as WorkerCall[])
}

const panel = (page: Page) => page.locator('.azx-waiting')
const rows = (page: Page) => panel(page).getByRole('list', { name: 'Waiting on' }).getByRole('listitem')
const summary = (page: Page) => panel(page).locator('.azx-waiting-count')
const fold = (page: Page, name: string) => panel(page).getByRole('button', { name, exact: true })
const folded = (page: Page, name: string) => panel(page).getByRole('list', { name, exact: true }).getByRole('listitem')
const hide = (page: Page, id: number) => panel(page).getByRole('button', { name: `Hide !${id} in this browser` })
const bringBack = (page: Page, id: number) => panel(page).getByRole('button', { name: `Bring back !${id}` })

let writes: string[]

test.beforeEach(({ context }) => {
  writes = []
  context.on('request', (request) => {
    if (request.method() !== 'GET' && /\/pullRequests\/\d+/i.test(request.url())) writes.push(`${request.method()} ${request.url()}`)
  })
})

test.afterEach(() => expect(writes, 'the section only reads').toEqual([]))

test('shows the live status of pull requests in two other organizations, open ones first and merged ones folded', async ({ context, page }) => {
  await serve(context, { description: `After ${MERGED}, ${ABANDONED} and ${OPEN}` })
  await page.goto(PR)

  await expect(summary(page)).toHaveText('1 open, 1 abandoned, 1 merged')
  await expect(rows(page)).toHaveText([/^!38 sa-light-settings-routeActive · hue_out_there · \S/, /^!1 Updated README\.mdAbandoned · test · \S/])
  await expect(fold(page, '1 merged')).toHaveAttribute('aria-expanded', 'false')
  await fold(page, '1 merged').click()
  await expect(fold(page, '1 merged')).toHaveAttribute('aria-expanded', 'true')
  await expect(folded(page, 'merged')).toHaveText([/^!39 minor route change to main\.jsMerged · hue_out_there · \S/])

  await expect(rows(page).first().getByRole('link')).toHaveAttribute(
    'href',
    'https://consultations.visualstudio.com/hue_out_there/_git/hue_out_there/pullrequest/38',
  )
  await page.locator('#__bolt-tab-files').click()
  await expect(panel(page)).toHaveCount(0)
})

test('says when all of them are merged, and when one cannot be read', async ({ context, page }) => {
  const pr = { description: MERGED }
  await serve(context, pr)
  await page.goto(PR)
  await expect(summary(page)).toHaveText('All merged')
  await expect(rows(page)).toHaveCount(0)

  pr.description = `${MERGED} ${HUE}/99999`
  await page.reload()
  await expect(summary(page)).toHaveText('1 unknown, 1 merged')
  await expect(rows(page)).toHaveText(['!99999 hue_out_thereNot found, or you have no access'])
})

test('signed out of an organization, says so, and shows the status when the user comes back from the sign-in', async ({ context, page }) => {
  await serve(context, { description: `${OPEN} ${MERGED} ${ABANDONED}` })
  const signIn = await signOutOfConsultations(context)
  await page.goto(PR)
  await expect(summary(page)).toHaveText('1 abandoned, 2 unknown')
  await expect(rows(page)).toHaveText([/^!1 /, '!38 hue_out_thereStatus unknown', '!39 hue_out_thereStatus unknown'])
  await expect(panel(page)).toContainText('Sign in to consultations to see 2 statuses')
  const link = panel(page).getByRole('link', { name: 'Sign in to consultations' })
  await expect(link).toHaveAttribute('target', '_blank')
  await expect(link).toHaveAttribute('href', 'https://consultations.visualstudio.com/hue_out_there/_git/hue_out_there/pullrequest/38')
  await expect(panel(page).getByRole('button', { name: 'Add a token for consultations' })).toBeVisible()

  await hide(page, 39).click()
  await expect(panel(page)).toContainText('Sign in to consultations to see 1 status')
  await hide(page, 38).click()
  await expect(panel(page)).not.toContainText('Sign in')
  await expect(summary(page)).toHaveText('1 abandoned')
  await fold(page, '2 hidden').click()
  await bringBack(page, 38).click()
  await expect(link).toBeVisible()

  await signIn()
  // Playwright keeps every tab visible, so this stands for the return to the tab.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })))
  await expect(summary(page)).toHaveText('1 open, 1 abandoned')
  await expect(panel(page)).not.toContainText('Sign in')
})

test('lists what the author links to, not what others do, and shows no section without a link', async ({ context, page }) => {
  const others = rawThread('Ana', `Like ${LIVE.repo}/pullrequest/7`)
  const replied = rawThread('Ana', 'Is it ready?')
  replied.comments.push(...rawThread(AUTHOR, `After ${ABANDONED}, not ${PR}`).comments)
  const pr = { description: `Goes after [the route one](${OPEN})`, threads: [others, replied, rawThread(AUTHOR, `Also after ${MERGED} and ${OPEN}`)] }
  await serve(context, pr)
  await page.goto(PR)
  await expect(summary(page)).toHaveText('1 open, 1 abandoned, 1 merged')
  await expect(rows(page)).toHaveText([/^!38 /, /^!1 /])

  pr.description = ''
  pr.threads = [others, replied]
  await page.reload()
  await expect(rows(page)).toHaveText([/^!1 /])

  pr.threads = [others]
  await page.reload()
  await expect(page.getByRole('button', { name: 'Copy target branch' })).toBeVisible()
  await page.waitForTimeout(2500)
  await expect(panel(page)).toHaveCount(0)
})

test('hides a row in this browser only, also after a reload and in another tab, and brings it back', async ({ context, page }) => {
  await signInAs(context, AUTHOR)
  await serve(context, { description: `${OPEN} ${ABANDONED}`, threads: [rawThread(AUTHOR, MERGED)] })
  await page.goto(PR)
  await expect(summary(page)).toHaveText('1 open, 1 abandoned, 1 merged')
  const otherTab = await context.newPage()
  await otherTab.goto(PR)
  await expect(rows(otherTab)).toHaveCount(2)

  await hide(page, 38).focus()
  await page.keyboard.press('Enter')
  await expect(rows(page)).toHaveText([/^!1 /])
  await expect(hide(page, 1)).toBeFocused()
  await expect(summary(page)).toHaveText('1 abandoned, 1 merged')
  await expect(rows(otherTab)).toHaveText([/^!1 /])
  await otherTab.close()

  await page.reload()
  await expect(rows(page)).toHaveText([/^!1 /])
  await expect(fold(page, '1 hidden')).toHaveAttribute('aria-expanded', 'false')
  await fold(page, '1 hidden').click()
  await expect(folded(page, 'hidden')).toHaveText([/^!38 sa-light-settings-routeActive/])
  await bringBack(page, 38).focus()
  await page.keyboard.press('Enter')
  await expect(rows(page)).toHaveText([/^!38 /, /^!1 /])
  await expect(fold(page, '1 hidden')).toHaveCount(0)
  await expect(fold(page, '1 merged')).toBeFocused()
})

test('keeps only the header and the fold when all are hidden, also on a completed pull request', async ({ context, page }) => {
  await serve(context, { description: `${OPEN} ${MERGED}`, status: 'completed' })
  await page.goto(PR)
  await fold(page, '1 merged').click()
  await hide(page, 39).click()
  await expect(summary(page)).toHaveText('1 open')
  await hide(page, 38).focus()
  await page.keyboard.press('Enter')
  await expect(panel(page)).toHaveText('Waiting on2 hidden')
  await expect(fold(page, '2 hidden')).toBeFocused()

  await page.reload()
  await expect(panel(page)).toHaveText('Waiting on2 hidden')
})

test('reads another organization with its saved token when the sign-in there has expired', async ({ context, page }) => {
  await serve(context, { description: `${OPEN} ${MERGED} ${ABANDONED}` })
  const calls = await signInWithToken(context, 'read-only', { accepted: true })
  await page.goto(PR)
  await expect(summary(page)).toHaveText('1 open, 1 abandoned, 1 merged')
  await expect(panel(page)).not.toContainText('Sign in')
  const made = await calls()
  expect(made.map(({ url }) => new URL(url).pathname)).toEqual(
    expect.arrayContaining(['/hue_out_there/_apis/git/repositories/hue_out_there/pullRequests/38', '/hue_out_there/_apis/git/repositories/hue_out_there/pullRequests/39']),
  )
  for (const call of made) expect(call).toMatchObject({ authorization: `Basic ${btoa(':read-only')}`, credentials: 'omit' })
})

test('a token that stopped working does not hide what the sign-in can still read', async ({ context, page }) => {
  await serve(context, { description: `${OPEN} ${MERGED}` })
  await savedTokens(context, { org: 'consultations', token: 'expired' })
  const worker = context.serviceWorkers()[0]!
  await worker.evaluate(() => {
    const scope = globalThis as any
    const realFetch = scope.fetch
    scope.fetch = (url: string, init: { headers: Record<string, string> }) =>
      init.headers.authorization ? Promise.resolve(Response.json({ message: 'TF400813' }, { status: 401 })) : realFetch(url, init)
  })
  await page.goto(PR)
  await expect(summary(page)).toHaveText('1 open, 1 merged')
  await expect(panel(page)).not.toContainText('stopped working')
})

test('says when the saved token stopped working, and opens the settings on its form', async ({ context, page }) => {
  await serve(context, { description: `${OPEN} ${MERGED}` })
  await signInWithToken(context, 'expired', { accepted: false })
  await page.goto(PR)
  await expect(summary(page)).toHaveText('2 unknown')
  await expect(rows(page)).toHaveText(['!38 hue_out_thereStatus unknown', '!39 hue_out_thereStatus unknown'])
  await expect(panel(page)).toContainText('Your token for consultations stopped working. It expired or was revoked. Replace it to see 2 statuses')
  await expect(panel(page)).not.toContainText('Sign in')

  const opened = context.waitForEvent('page')
  await panel(page).getByRole('button', { name: 'Replace token for consultations' }).click()
  const settings = await opened
  await expect(settings.getByLabel('Organization URL')).toHaveValue('https://consultations.visualstudio.com')
  await expect(settings.getByLabel('Token', { exact: true })).toBeFocused()
  await expect(settings.getByRole('link', { name: 'Create a token in consultations' })).toBeVisible()

  await settings.getByLabel('Organization URL').fill('https://dev.azure.com/other')
  const pages = context.pages().length
  await panel(page).getByRole('button', { name: 'Replace token for consultations' }).click()
  await expect(settings.getByLabel('Organization URL')).toHaveValue('https://consultations.visualstudio.com')
  expect(context.pages()).toHaveLength(pages)
})
