import { useEffect, useState } from 'react'
import { browser } from 'wxt/browser'
import { loadSettings, PREFIX, type Settings, type Stored } from './settings'

/** Null until the stored settings are read, so nothing acts on defaults the user has turned off. */
export function useSettings(): Settings | null {
  const [settings, setSettings] = useState<Settings | null>(null)
  useEffect(() => {
    const load = () => void loadSettings().then(setSettings)
    const onChange = (changes: Stored) => {
      if (Object.keys(changes).some((key) => key.startsWith(PREFIX))) load()
    }
    const { onChanged } = browser.storage.sync
    onChanged.addListener(onChange)
    load()
    return () => onChanged.removeListener(onChange)
  }, [])
  return settings
}
