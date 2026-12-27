import { useEffect, useState } from 'react'
import { browser } from 'wxt/browser'

/** A value in the extension's local storage, kept up to date. Undefined until it is read, or when it is not there. */
export function useLocal<T>(key: string): T | undefined {
  const [value, setValue] = useState<T>()
  useEffect(() => {
    const load = () => void browser.storage.local.get(key).then((all) => setValue(all[key] as T | undefined))
    const onChange = (changes: Record<string, unknown>) => {
      if (key in changes) load()
    }
    const { onChanged } = browser.storage.local
    onChanged.addListener(onChange)
    load()
    return () => onChanged.removeListener(onChange)
  }, [key])
  return value
}
