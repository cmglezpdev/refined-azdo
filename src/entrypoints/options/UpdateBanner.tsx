import { browser } from 'wxt/browser'
import { availableUpdate, installedVersion, READY_KEY, RELEASE_KEY, updatedByStore } from '@/app/updates'
import { GITHUB_REPO } from '@/constants'
import { isNewer, type Release } from '@/domain/version'
import { useLocal } from './useLocal'

const INSTALL_STEPS = `https://github.com/${GITHUB_REPO}#1-download-the-extension`

export const UpdateBanner = ({ enabled }: { enabled: boolean }) => (updatedByStore() ? <ReadyBanner /> : <ReleaseBanner enabled={enabled} />)

function ReadyBanner() {
  const ready = useLocal<string>(READY_KEY)
  if (!ready || !isNewer(ready, installedVersion())) return null
  return (
    <section className="update" aria-labelledby="update-title">
      <div className="field-header">
        <h2 id="update-title">Version {ready} is ready</h2>
        <a className="link" href={`https://github.com/${GITHUB_REPO}/releases/tag/v${ready}`} target="_blank" rel="noreferrer">
          What's new
        </a>
      </div>
      <p>You have version {installedVersion()}. The browser installs the new one by itself when Refined AzDO is idle, or now with this button.</p>
      <div className="update-reload">
        <button type="button" className="button" onClick={() => browser.runtime.reload()}>
          Install now
        </button>
        <span className="hint">This page closes. Then reload your Azure DevOps tabs.</span>
      </div>
    </section>
  )
}

function ReleaseBanner({ enabled }: { enabled: boolean }) {
  const update = availableUpdate(useLocal<Release>(RELEASE_KEY), enabled)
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
