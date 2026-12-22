import { browser } from 'wxt/browser'
import { GITHUB_REPO } from '@/constants'
import { isNewer, parseRelease, type Release } from '@/domain/version'
import { loadSettings, PREFIX } from './settings'

/*
 * Loaded unpacked, the extension is never updated by the browser. The service worker asks GitHub for the
 * latest release and keeps it in `latestRelease`. The icon's badge and the settings page's banner both show
 * `availableUpdate` of that.
 */
export const RELEASE_KEY = 'latestRelease'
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

async function checkForUpdate() {
  if (!(await loadSettings()).updateCheck) return
  try {
    const response = await fetch(LATEST_URL, { headers: { Accept: 'application/vnd.github+json' } })
    // A failed or odd answer keeps the release seen last.
    const release = response.ok ? parseRelease(await response.json()) : null
    if (release) await browser.storage.local.set({ [RELEASE_KEY]: release })
  } catch (error) {
    console.warn('Refined AzDO could not check for a new version', error)
  }
}

export function watchForUpdates() {
  if (updatedByStore()) return
  // Alarms and badges can be lost when the browser restarts.
  const start = () => {
    void browser.alarms.create(ALARM, { periodInMinutes: EVERY_MINUTES })
    void showBadge()
    void checkForUpdate()
  }
  browser.runtime.onInstalled.addListener(start)
  browser.runtime.onStartup.addListener(start)
  browser.alarms.onAlarm.addListener(({ name }) => name === ALARM && void checkForUpdate())
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && RELEASE_KEY in changes) void showBadge()
    if (area === 'sync' && Object.keys(changes).some((key) => key.startsWith(`${PREFIX}updateCheck`))) {
      void showBadge()
      void checkForUpdate()
    }
  })
}
