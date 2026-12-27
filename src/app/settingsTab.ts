import { browser } from 'wxt/browser'

/*
 * A content script cannot open an extension page, so it asks the service worker to open the settings page at a
 * hash: the form for one organization, or the changelog.
 */
interface OpenSettings {
  type: 'azx:open-settings'
  hash: string
}

export const openSettingsAt = (hash: string) => void browser.runtime.sendMessage<OpenSettings>({ type: 'azx:open-settings', hash })

export function answerOpenSettings() {
  browser.runtime.onMessage.addListener((message: unknown) => {
    const { type, hash } = (message ?? {}) as Partial<OpenSettings>
    if (type === 'azx:open-settings' && hash?.startsWith('#')) void showSettings(hash)
  })
}

/** In the settings tab that is open, or in a new one. */
async function showSettings(hash: string) {
  const page = browser.runtime.getURL('/options.html')
  const url = page + hash
  const tabs = await browser.runtime.getContexts({ contextTypes: ['TAB'] })
  const open = tabs.find(({ documentUrl }) => documentUrl?.startsWith(page))
  if (!open) return void (await browser.tabs.create({ url }))
  await browser.tabs.update(open.tabId, { url, active: true })
  await browser.windows.update(open.windowId, { focused: true })
}
