import { join } from 'node:path'
import { test as base, chromium, type BrowserContext, type Page } from '@playwright/test'
import type { Settings } from '../src/app/settings'

/**
 * Loads the built extension and opens real pull requests in public Azure DevOps projects, so the tests run
 * against the page Microsoft ships today. Nobody is signed in there. Tests that need a user, a bot comment or
 * a write answer those API calls themselves with `mockJson`.
 */
export const LIVE = {
  repo: 'https://dev.azure.com/nekoiru/agentic-azure-devops/_git/repo-demo-02',
  /** Active. 3 changed files, 18 active threads, `workitem-5-create-beautiful-webpage` into `main`. */
  prId: 6,
  authorId: 'e812a807-4726-692a-a191-8e643c43f075',
}

const OUT_DIR = process.env.AZX_OUT_DIR ?? '.output'

/** A fresh browser with the built extension. `store/capture.ts` uses it too, with the size of a store screenshot. */
export function launchExtension(viewport = { width: 1500, height: 950 }) {
  const extension = join(process.cwd(), OUT_DIR, 'chrome-mv3')
  return chromium.launchPersistentContext('', {
    channel: 'chromium',
    viewport,
    permissions: ['clipboard-read', 'clipboard-write'],
    // Tests never ask GitHub for the latest release. Those that need one answer it with `context.route`.
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`, '--host-resolver-rules=MAP api.github.com ~NOTFOUND'],
  })
}

export const test = base.extend<{ context: BrowserContext; page: Page }>({
  context: async ({}, use) => {
    const context = await launchExtension()
    await use(context)
    await context.unrouteAll({ behavior: 'ignoreErrors' })
    await context.close()
  },
  page: async ({ context }, use) => {
    await use(context.pages()[0] ?? (await context.newPage()))
  },
})

export { expect } from '@playwright/test'

export interface Captured {
  method: string
  url: string
  body: unknown
}

/** Answers every call to `url` with `json`, or with what `json` returns. Returns the calls it answered. */
export async function mockJson(context: BrowserContext, url: RegExp, json: unknown | ((call: Captured) => unknown)): Promise<Captured[]> {
  const calls: Captured[] = []
  await context.route(url, async (route) => {
    const request = route.request()
    const call = { method: request.method(), url: request.url(), body: request.postDataJSON() as unknown }
    calls.push(call)
    await route.fulfill({ json: typeof json === 'function' ? (json as (call: Captured) => unknown)(call) : json })
  })
  return calls
}

export const signInAs = (context: BrowserContext, id: string, name = 'Test User') =>
  mockJson(context, /_apis\/connectionData/, { authenticatedUser: { id, providerDisplayName: name, descriptor: `aad.${id}` } })

/** Saves settings the way the settings page does, in the one part that a short value needs. */
export async function saveSettings(context: BrowserContext, settings: Partial<Settings>) {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'))
  const items = Object.entries(settings).flatMap(([name, value]) => [
    [`settings.${name}`, 1],
    [`settings.${name}.0`, JSON.stringify(value)],
  ])
  await worker.evaluate((stored) => (globalThis as any).chrome.storage.sync.set(stored), Object.fromEntries(items))
}

type SavedToken = { token: string; account: string; addedOn: string }

/** The saved tokens by organization, from the extension's own database. With `add`, saves that one first. */
export async function savedTokens(context: BrowserContext, add?: { org: string; token: string }): Promise<Record<string, SavedToken>> {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'))
  return worker.evaluate(async (add) => {
    const done = (request: any) => new Promise<any>((resolve, reject) => ((request.onsuccess = () => resolve(request.result)), (request.onerror = reject)))
    const opening = (globalThis as any).indexedDB.open('org-tokens', 1)
    opening.onupgradeneeded = () => opening.result.createObjectStore('tokens')
    const database = await done(opening)
    const store = database.transaction('tokens', 'readwrite').objectStore('tokens')
    if (add) await done(store.put({ token: add.token, account: 'Ana', addedOn: '2026-12-01T00:00:00Z' }, add.org))
    const [names, entries] = [await done(store.getAllKeys()), await done(store.getAll())]
    database.close()
    return Object.fromEntries(names.map((name: string, index: number) => [name, entries[index]]))
  }, add)
}

let nextThreadId = 900_000

/** A thread in the shape the Azure DevOps API returns. */
export function rawThread(author: string, content: string, over: Record<string, unknown> = {}) {
  return {
    id: nextThreadId++,
    status: 'active',
    threadContext: null,
    comments: [
      {
        id: 1,
        commentType: 'text',
        content,
        publishedDate: '2026-12-11T10:00:00Z',
        author: { id: author, displayName: author },
      },
    ],
    ...over,
  }
}

const PAGE_STATUS = { active: 1, fixed: 2, wontFix: 3, closed: 4, byDesign: 5, pending: 6 }

/** A thread as the page embeds it: numbers for words, and its own format for dates. */
const toPageThread = (thread: ReturnType<typeof rawThread>) => ({
  ...thread,
  status: PAGE_STATUS[thread.status as keyof typeof PAGE_STATUS],
  pullRequestThreadContext: thread.threadContext && {
    iterationContext: { firstComparingIteration: 1, secondComparingIteration: 1 },
    changeTrackingId: 1,
  },
  publishedDate: thread.comments[0]!.publishedDate,
  lastUpdatedDate: thread.comments[0]!.publishedDate,
  isDeleted: false,
  comments: thread.comments.map((comment) => ({ ...comment, commentType: 1, parentCommentId: 0, usersLiked: [] })),
})

export interface MockPush {
  /** The place of the thread that it is above. */
  above: number
  commits: string[]
  hasMoreCommits?: boolean
  /** 16 for a new target branch, 32 for resolved conflicts. */
  reason?: number
}

/**
 * Signs in on the live pull request and puts these threads and pushes at the top of its overview, newest first,
 * above its own active threads and 2 pushes. The API knows only these threads. Returns the changes that the page
 * makes to them.
 */
export async function mockFeed(
  context: BrowserContext,
  threads: ReturnType<typeof rawThread>[],
  pushes: MockPush[] = [],
  /** Changes the rest of the page's text, such as its title. */
  edit = (text: string) => text,
): Promise<Captured[]> {
  const newest = Date.parse('2026-12-11T10:00:00Z')
  const commit = { commitId: 'f62afafbbe2c9ca1cf842cc77aea88d15b077092' }
  const iterations = pushes
    .map(({ above, commits, hasMoreCommits = false, reason = 0 }, index) => {
      const date = `/Date(${newest - above * 60_000 + 30_000 - index * 1000})/`
      const author = { name: 'Ana', email: null, date, imageUrl: null }
      return {
        id: 3 + pushes.length - index,
        author: { id: 'ana', displayName: 'Ana' },
        createdDate: date,
        updatedDate: date,
        sourceRefCommit: commit,
        targetRefCommit: commit,
        commonRefCommit: commit,
        commits: commits.map((comment) => ({ ...commit, comment, author, committer: author })),
        hasMoreCommits,
        reason,
        oldTargetRefName: 'refs/heads/old',
        newTargetRefName: 'refs/heads/new',
        push: { pushId: 1 },
      }
    })
    .reverse()
  const pageIterations = iterations.map((iteration) => `,${JSON.stringify(iteration).replace(/\/Date\((\d+)\)\//g, '\\/Date($1)\\/')}`).join('')
  threads.forEach((thread, index) => thread.comments.forEach((comment) => (comment.publishedDate = new Date(newest - index * 60_000).toISOString())))
  await signInAs(context, LIST_USER, 'Me')
  const patch = (text: string) =>
    edit(text)
      .replace('"ms.vss-web.user-claims-data":{', '"ms.vss-web.user-claims-data":{"member":true,')
      .replace('"isAnonymous":true', '"isAnonymous":false')
      .replace(/("repoV2\/[^"]*":)\d+/g, '$132766')
      .replace(/"iterations":\[.*?"push":\{"pushId":\d+\}\}(?=\])/s, (native) => native + pageIterations)
      .replace('"discussionThreads":[', () => {
        const json = JSON.stringify(threads.map(toPageThread)).replace(/</g, '\\u003c')
        return `"discussionThreads":[${json.slice(1, -1).replace(/"(\d{4}-\d\d-\d\dT[\d:.]+Z)"/g, (_, date: string) => `"\\/Date(${Date.parse(date)})\\/"`)},`
      })
  for (const url of [/_git\/repo-demo-02\/pullrequest\/6/, /HierarchyQuery/]) {
    await context.route(url, async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, body: patch(await response.text()) })
    })
  }
  await mockJson(context, /pullRequests\/6\/threads\?/, () => ({ value: threads }))
  return mockJson(context, /pullRequests\/6\/threads\/\d+$/, ({ url, body }: Captured) => {
    const thread = threads.find(({ id }) => url.endsWith(`/threads/${id}`))!
    const { status } = body as { status: number }
    thread.status = Object.keys(PAGE_STATUS)[status - 1]!
    return { ...toPageThread(thread), comments: [] }
  })
}

export interface ListedPr {
  id: number
  title?: string
  isDraft?: boolean
  /** The signed-in user when left out. */
  author?: string
  tags?: string[]
  conflicts?: boolean
  updatedDaysAgo?: number
  threads?: unknown[]
  /** The signed-in user's vote. Azure DevOps sorts "Assigned to me" into tabs by it. */
  vote?: number
  /** Only the API says it, so the page shows nothing of its own for it. */
  autoComplete?: boolean
  /** Reviewers marked required on the PR, with their votes. */
  required?: { name: string; vote: number }[]
}

/** The id that the page itself uses for an anonymous visitor. */
export const LIST_USER = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'

const PAGE_SIZE = 50
const DAY_MS = 24 * 60 * 60 * 1000
const LIST_DATA = 'ms.vss-code-web.prs-list-data-provider'
const STATS_DATA = 'ms.vss-code-web.pullrequests-artifact-stats-data-provider'
const listedRepo = {
  id: '5bf16e30-9fb4-45a3-a103-10a8f930c66c',
  name: 'repo-demo-02',
  project: { id: '5f1340e4-4ead-4d08-8846-6417a8c4050b', name: 'agentic-azure-devops' },
}

/** `forPage` gives the numbers and dates that the page asks for. The public API has names and ISO dates. */
export function rawListedPr(
  { id, title = `Pull request ${id}`, isDraft = false, author = LIST_USER, tags, conflicts = false, vote, autoComplete = false, required = [] }: ListedPr,
  forPage: boolean,
) {
  const created = Date.parse('2026-01-01T10:00:00Z')
  return {
    pullRequestId: id,
    codeReviewId: id,
    title,
    repository: listedRepo,
    status: forPage ? 1 : 'active',
    mergeStatus: forPage ? (conflicts ? 2 : 3) : conflicts ? 'conflicts' : 'succeeded',
    createdBy: { id: author, displayName: author === LIST_USER ? 'Me' : author },
    creationDate: forPage ? `/Date(${created})/` : new Date(created).toISOString(),
    sourceRefName: `refs/heads/pr-${id}`,
    targetRefName: 'refs/heads/main',
    reviewers: [
      ...(vote === undefined ? [] : [{ id: LIST_USER, displayName: 'Me', vote }]),
      ...required.map(({ name, vote }) => ({ id: name, displayName: name, vote, isRequired: true })),
    ],
    labels: tags?.map((name) => ({ id: name, name, active: true })),
    isDraft,
    supportsIterations: true,
    autoCompleteSetBy: autoComplete && !forPage ? { id: LIST_USER, displayName: 'Me' } : undefined,
  }
}

/**
 * Signs in on the PR list with these PRs: `mine` and `assigned` are its two sections on Mine, `active` is the
 * Active tab. Returns the pages that the page asked for on its other tabs.
 */
export async function mockPrList(
  context: BrowserContext,
  { mine = [], assigned = [], active = [] }: Partial<Record<'mine' | 'assigned' | 'active', ListedPr[]>>,
): Promise<Captured[]> {
  const all = new Map([...mine, ...assigned, ...active].map((pr) => [pr.id, pr]))
  await signInAs(context, LIST_USER, 'Me')
  await context.route(/_git\/repo-demo-02\/pullrequests/, async (route) => {
    const response = await route.fetch()
    const body = (await response.text()).replace('"ms.vss-web.user-claims-data":{', '"ms.vss-web.user-claims-data":{"member":true,')
    await route.fulfill({ response, body })
  })
  const asPage = (json: unknown) => ({ contentType: 'application/json', body: JSON.stringify(json).replace(/\/Date\((\d+)\)\//g, '\\/Date($1)\\/') })
  await context.route(/HierarchyQuery/, (route) => {
    const { contributionIds, dataProviderContext } = route.request().postDataJSON() as {
      contributionIds: string[]
      dataProviderContext: { properties: { artifactIds: { artifactId: string }[] } }
    }
    if (contributionIds.includes(LIST_DATA)) {
      const queries = [
        { id: 'createdByMe', title: 'Created by me', status: 1, authorId: LIST_USER },
        { id: 'assignedToMe', title: 'Assigned to me', status: 1, groupByVote: true },
      ]
      const queryResults = Object.fromEntries([mine, assigned].map((prs, index) => [queries[index]!.id, { ids: prs.map(({ id }) => id), hasMore: false }]))
      const pullRequests = Object.fromEntries([...all].map(([id, pr]) => [id, rawListedPr(pr, true)]))
      return route.fulfill(asPage({ dataProviders: { [LIST_DATA]: { queries, queryResults, pullRequests } } }))
    }
    if (!contributionIds.includes(STATS_DATA)) return route.continue()
    const stats = dataProviderContext.properties.artifactIds.map((artifact) => {
      const pr = all.get(Number(/\d+$/.exec(artifact.artifactId)![0]))
      const lastUpdatedDate = `/Date(${Date.now() - (pr?.updatedDaysAgo ?? 0) * DAY_MS - 60_000})/`
      return { ...artifact, pullRequestArtifactId: artifact.artifactId, commentsCount: pr?.threads?.length ?? 0, activeCommentsCount: 0, newThreadsCount: null, lastUpdatedDate }
    })
    return route.fulfill(asPage({ dataProviders: { [STATS_DATA]: { 'TFS.VersionControl.PullRequestListArtifactStatsProvider.artifactStats': stats } } }))
  })
  const pages: Captured[] = []
  await context.route(/pullRequests\?searchCriteria\.status=\d/i, (route) => {
    const url = route.request().url()
    pages.push({ method: 'GET', url, body: null })
    const skip = Number(new URL(url).searchParams.get('$skip'))
    return route.fulfill(asPage(active.slice(skip, skip + PAGE_SIZE).map((pr) => rawListedPr(pr, true))))
  })
  // The API stops at 200, as the real one does.
  await mockJson(context, /pullrequests\?searchCriteria\.status=active/, { value: [...all.values()].slice(0, 200).map((pr) => rawListedPr(pr, false)) })
  await mockJson(context, /pullRequests\/\d+\?/, ({ url }: Captured) => rawListedPr(all.get(prIdOf(url))!, false))
  await mockJson(context, /pullRequests\/\d+\/threads/, ({ url }: Captured) => ({ value: all.get(prIdOf(url))?.threads ?? [] }))
  return pages
}

const prIdOf = (url: string) => Number(/pullRequests\/(\d+)/.exec(url)![1])

/**
 * PR 6 with PR 10291 merged into it. 10291 wrote `index.html`, both changed `README.md`, and `.gitignore` is only PR 6's.
 * The commit lists are what `buildStack` reads: 10291's commits are inside PR 6 but not on its first-parent line.
 */
export async function mockMergedPr(context: BrowserContext) {
  const id = (letter: string) => letter.repeat(40)
  const [TARGET, MINE, MERGE, THEIRS] = [id('0'), id('a'), id('b'), id('c')]
  const raw = (prId: number, source: string, commit: string) => ({
    pullRequestId: prId,
    title: `PR ${prId}`,
    status: 'active',
    createdBy: { id: 'someone', displayName: 'Someone' },
    sourceRefName: `refs/heads/${source}`,
    targetRefName: 'refs/heads/main',
    lastMergeSourceCommit: { commitId: commit },
    lastMergeTargetCommit: { commitId: TARGET },
    repository: { id: 'repo', project: { id: 'project' } },
  })
  const mine = { ...raw(LIVE.prId, 'mine', MINE), description: `After ${LIVE.repo}/pullrequest/7` }
  const commits = (...ids: string[]) => ({
    value: ids.map((commitId) => ({ commitId, comment: '', author: { name: 'Someone', date: '2026-12-01T00:00:00Z' } })),
  })
  const changes = (files: Record<string, string>) => ({
    commonCommit: TARGET,
    changes: Object.entries(files).map(([path, objectId]) => ({ changeType: 'edit', item: { path, objectId } })),
  })
  await mockJson(context, /\/pullRequests\/6\?/, mine)
  await mockJson(context, /\/pullrequests\?searchCriteria/, { value: [mine, raw(10291, 'theirs', THEIRS)] })
  await mockJson(context, /\/repositories\/[^/]+\/commits\?/, ({ url }: { url: string }) => {
    const query = new URL(url).searchParams
    if (query.get('searchCriteria.compareVersion.version') === THEIRS) return commits(THEIRS)
    if (query.get('searchCriteria.itemPath')) return commits(MINE, THEIRS)
    return query.get('searchCriteria.historyMode') === 'firstParent' ? commits(MINE, MERGE) : commits(MINE, MERGE, THEIRS)
  })
  await mockJson(context, /\/diffs\/commits\?/, ({ url }: { url: string }) =>
    new URL(url).searchParams.get('targetVersion') === THEIRS
      ? changes({ '/index.html': 'same', '/README.md': 'theirs' })
      : changes({ '/index.html': 'same', '/README.md': 'both', '/.gitignore': 'mine' }),
  )
}

export type MockTimes = Record<number, { spent?: number; estimate?: number } | null>

/**
 * Links these work items of the live project to the live pull request, with these times. A null one cannot be read.
 * The page reads the rest of each work item itself. Change the object to change what the next call gets.
 */
export async function mockWorkItems(context: BrowserContext, times: MockTimes): Promise<Captured[]> {
  await mockJson(context, /pullRequests\/6\/workitems/i, () => Object.keys(times).map((id) => ({ id, url: 'x' })))
  return mockJson(context, /wit\/workitems\?.*api-version=7\.1/, () => ({
    value: Object.entries(times).map(
      ([id, time]) =>
        time && {
          id: Number(id),
          fields: { 'Microsoft.VSTS.Scheduling.CompletedWork': time.spent, 'Microsoft.VSTS.Scheduling.OriginalEstimate': time.estimate },
        },
    ),
  }))
}

/** Switches the open page to the Dark theme of Azure DevOps, which anonymous visitors have no menu for. */
export const useDarkTheme = (page: Page) =>
  page.evaluate(() => {
    const element = document.querySelector('.bolt-page, .repos-pr-header, .repos-pr-list')!
    const key = Object.keys(element).find((name) => /^__react(Fiber|InternalInstance)/.test(name))!
    let fiber = (element as any)[key]
    while (!fiber.memoizedProps?.pageContext && !fiber.stateNode?.context?.pageContext) fiber = fiber.return
    const { pageContext } = fiber.memoizedProps?.pageContext ? fiber.memoizedProps : fiber.stateNode.context
    const themes = pageContext.getService('IVssThemeService')
    themes.applyTheme(themes.getTheme('ms.vss-web.vsts-theme-dark'))
  })
