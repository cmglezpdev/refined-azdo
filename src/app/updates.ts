import { browser } from 'wxt/browser'
import { GITHUB_REPO } from '@/constants'
import { isNewer, parseRelease, type Release } from '@/domain/version'
import { loadSettings, PREFIX } from './settings'

/*
 * Loaded unpacked, the extension is never updated by the browser. The service worker asks GitHub for the
 * latest release every 6 hours, and the settings page asks when it opens and on a click. Both keep it in
 * `latestRelease`. The icon's badge and the settings page's banner both show `availableUpdate` of that.
 */
export const RELEASE_KEY = 'latestRelease'
/** When the last check got an answer, in milliseconds. */
export const CHECKED_KEY = 'lastCheckedAt'
/** The version whose notes the user was last told about. */
export const LAST_SEEN_KEY = 'lastSeenVersion'
/** The version that the store copy downloaded. The browser installs it when the service worker stops, or on a reload. */
export const READY_KEY = 'readyUpdate'
const LATEST_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`
const ALARM = 'update-check'
const EVERY_MINUTES = 6 * 60

export const installedVersion = () => browser.runtime.getManifest().version

/** Chrome and Edge add `update_url` to the manifest of what they installed from their store, and update it themselves. */
export const updatedByStore = () => 'update_url' in browser.runtime.getManifest()

/** The release to update to, or null. */
export function availableUpdate(latest: Release | undefined, enabled: boolean): Release | null {
  return enabled && latest && isNewer(latest.version, installedVersion()) ? latest : null
}

export async function readLatestRelease(): Promise<Release | undefined> {
  return (await browser.storage.local.get(RELEASE_KEY))[RELEASE_KEY] as Release | undefined
}

async function showBadge() {
  const [latest, { updateCheck }] = await Promise.all([readLatestRelease(), loadSettings()])
  const update = availableUpdate(latest, updateCheck)
  await Promise.all([
    browser.action.setBadgeText({ text: update ? 'NEW' : '' }),
    browser.action.setBadgeBackgroundColor({ color: '#0078d4' }),
    browser.action.setTitle({ title: update ? `Refined AzDO: version ${update.version} is out` : browser.runtime.getManifest().action!.default_title! }),
  ])
}

export type CheckResult = { kind: 'upToDate' } | { kind: 'available'; version: string } | { kind: 'throttled' } | { kind: 'failed' }

/** Asks GitHub, or the store that installed this copy, whether a newer version is out. */
export async function checkForUpdate(): Promise<CheckResult> {
  const result = updatedByStore() ? await askStore() : await askGitHub()
  if (result.kind === 'upToDate' || result.kind === 'available') await browser.storage.local.set({ [CHECKED_KEY]: Date.now() })
  return result
}

async function askGitHub(): Promise<CheckResult> {
  try {
    const response = await fetch(LATEST_URL, { headers: { Accept: 'application/vnd.github+json' } })
    // A failed or odd answer keeps the release seen last.
    const release = response.ok ? parseRelease(await response.json()) : null
    if (!release) return { kind: 'failed' }
    await browser.storage.local.set({ [RELEASE_KEY]: release })
    return isNewer(release.version, installedVersion()) ? { kind: 'available', version: release.version } : { kind: 'upToDate' }
  } catch (error) {
    console.warn('Refined AzDO could not check for a new version', error)
    return { kind: 'failed' }
  }
}

/** The browser checks its store by itself every few hours. This asks now, and the browser refuses when asked too often. */
async function askStore(): Promise<CheckResult> {
  try {
    const { status, version } = await browser.runtime.requestUpdateCheck()
    if (status === 'throttled') return { kind: 'throttled' }
    return status === 'update_available' && version ? { kind: 'available', version } : { kind: 'upToDate' }
  } catch (error) {
    console.warn('Refined AzDO could not check for a new version', error)
    return { kind: 'failed' }
  }
}

async function checkIfOn() {
  if ((await loadSettings()).updateCheck) await checkForUpdate()
}

function watchStoreUpdates() {
  browser.runtime.onUpdateAvailable.addListener(({ version }) => void browser.storage.local.set({ [READY_KEY]: version }))
  const forgetInstalled = async () => {
    const ready = (await browser.storage.local.get(READY_KEY))[READY_KEY] as string | undefined
    if (ready && !isNewer(ready, installedVersion())) await browser.storage.local.remove(READY_KEY)
  }
  browser.runtime.onInstalled.addListener(() => void forgetInstalled())
  browser.runtime.onStartup.addListener(() => void forgetInstalled())
}

async function saveSeenVersionIfNone(version: string) {
  if (!(LAST_SEEN_KEY in (await browser.storage.local.get(LAST_SEEN_KEY)))) await browser.storage.local.set({ [LAST_SEEN_KEY]: version })
}

export function watchForUpdates() {
  // A new user has nothing to be told about. One updating from an older version may have none saved yet.
  browser.runtime.onInstalled.addListener(({ reason, previousVersion }) => {
    if (reason === 'install') void browser.storage.local.set({ [LAST_SEEN_KEY]: installedVersion() })
    if (reason === 'update' && previousVersion) void saveSeenVersionIfNone(previousVersion)
  })
  if (updatedByStore()) return watchStoreUpdates()
  // Alarms and badges can be lost when the browser restarts.
  const start = () => {
    void browser.alarms.create(ALARM, { periodInMinutes: EVERY_MINUTES })
    void showBadge()
    void checkIfOn()
  }
  browser.runtime.onInstalled.addListener(start)
  browser.runtime.onStartup.addListener(start)
  browser.alarms.onAlarm.addListener(({ name }) => name === ALARM && void checkIfOn())
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && RELEASE_KEY in changes) void showBadge()
    if (area === 'sync' && Object.keys(changes).some((key) => key.startsWith(`${PREFIX}updateCheck`))) {
      void showBadge()
      void checkIfOn()
    }
  })
}
