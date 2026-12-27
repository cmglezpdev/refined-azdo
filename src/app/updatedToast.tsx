import { useEffect } from 'react'
import { browser } from 'wxt/browser'
import { entriesSince } from '@/domain/changelog'
import { isNewer } from '@/domain/version'
import { CHANGELOG } from './changelog'
import { openSettingsAt } from './settingsTab'
import { useToast } from './toast'
import { installedVersion, LAST_SEEN_KEY } from './updates'

/** After an update, the first Azure DevOps page says so once, with a link to the notes. It opens no tab by itself. */
export function UpdatedToast() {
  const toast = useToast()
  useEffect(() => {
    const installed = installedVersion()
    void browser.storage.local.get(LAST_SEEN_KEY).then(async ({ [LAST_SEEN_KEY]: lastSeen }) => {
      if (typeof lastSeen !== 'string' || !isNewer(installed, lastSeen)) return
      await browser.storage.local.set({ [LAST_SEEN_KEY]: installed })
      if (!entriesSince(CHANGELOG, lastSeen, installed).length) return
      toast({ text: `Refined AzDO updated to ${installed}`, action: { label: "See what's new", run: () => openSettingsAt('#changelog') } })
    })
  }, [toast])
  return null
}
