import { browser } from 'wxt/browser'
import { loadSettings, PREFIX } from './settings'
import { updatedByStore } from './updates'

const ICONS = { 16: '/icon-16.png', 48: '/icon-48.png', 128: '/icon-128.png' }
const ORANGE_ICONS = { 16: '/icon-dev-16.png', 48: '/icon-dev-48.png', 128: '/icon-dev-128.png' }

async function setIcon() {
  const { orangeIcon } = await loadSettings()
  await browser.action.setIcon({ path: orangeIcon ? ORANGE_ICONS : ICONS })
}

/** A copy from GitHub shows an orange icon in the toolbar, so it stands apart from the one from the Chrome Web Store. */
export function showGithubIcon() {
  if (updatedByStore()) return
  // The browser forgets the icon when it restarts.
  browser.runtime.onInstalled.addListener(() => void setIcon())
  browser.runtime.onStartup.addListener(() => void setIcon())
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && Object.keys(changes).some((key) => key.startsWith(`${PREFIX}orangeIcon`))) void setIcon()
  })
}
