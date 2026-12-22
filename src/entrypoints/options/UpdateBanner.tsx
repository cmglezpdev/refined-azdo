import { useEffect, useState } from 'react'
import { browser } from 'wxt/browser'
import { availableUpdate, installedVersion, readLatestRelease, RELEASE_KEY } from '@/app/updates'
import { GITHUB_REPO } from '@/constants'
import type { Release } from '@/domain/version'

const INSTALL_STEPS = `https://github.com/${GITHUB_REPO}#1-download-the-extension`

function useLatestRelease(): Release | undefined {
  const [latest, setLatest] = useState<Release>()
  useEffect(() => {
    const load = () => void readLatestRelease().then(setLatest)
    const onChange = (changes: Record<string, unknown>) => {
      if (RELEASE_KEY in changes) load()
    }
    const { onChanged } = browser.storage.local
    onChanged.addListener(onChange)
    load()
    return () => onChanged.removeListener(onChange)
  }, [])
  return latest
}

export function UpdateBanner({ enabled }: { enabled: boolean }) {
  const update = availableUpdate(useLatestRelease(), enabled)
  if (!update) return null
  return (
    <section className="update" aria-labelledby="update-title">
      <div className="field-header">
        <h2 id="update-title">Version {update.version} is out</h2>
        <a className="link" href={update.url} target="_blank" rel="noreferrer">
          What's new
        </a>
      </div>
      <p>
        You have version {installedVersion()}. To update, run the{' '}
        <a className="link" href={INSTALL_STEPS} target="_blank" rel="noreferrer">
          install command
        </a>{' '}
        again. If you built it from source, run <code>git pull</code>, <code>pnpm install</code> and <code>pnpm build</code>.
      </p>
      <div className="update-reload">
        <button type="button" className="button" onClick={() => browser.runtime.reload()}>
          Reload the extension
        </button>
        <span className="hint">This page closes. Then reload your Azure DevOps tabs.</span>
      </div>
    </section>
  )
}
