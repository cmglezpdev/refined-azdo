import { prUrl } from '@/app/route'
import type { PrState } from '@/azdo/queries'
import { openTokenForm } from '@/azdo/tokens'
import type { RepoRef } from '@/domain/model'
import { orgOf } from './list'

type Item = { repoRef: RepoRef; prId: number; state: PrState }

const BUTTON = 'bolt-button bolt-link-button enabled bolt-focus-treatment flex-noshrink'

const statuses = (count: number) => (count === 1 ? '1 status' : `${count} statuses`)

/** One line for each organization whose pull requests cannot be read without a sign-in or a new token. */
export function SignIns({ prs }: { prs: Item[] }) {
  const byOrg = Map.groupBy(
    prs.filter(({ state }) => state.kind === 'signed-out' || state.kind === 'token-rejected'),
    ({ repoRef, state }) => `${state.kind}:${orgOf(repoRef.orgUrl)}`,
  )
  return [...byOrg].map(([key, items]) => {
    const [{ repoRef, prId, state }] = items as [Item]
    const org = orgOf(repoRef.orgUrl)
    const addToken = (label: string) => (
      <button type="button" className={BUTTON} onClick={() => openTokenForm(repoRef.orgUrl)} aria-label={`${label} for ${org}`}>
        {label}
      </button>
    )
    return (
      <div key={key} className="azx-waiting-sign-in body-s flex-row flex-center">
        {state.kind === 'token-rejected' ? (
          <>
            <span className="flex-grow">
              Your token for {org} stopped working. It expired or was revoked. Replace it to see {statuses(items.length)}
            </span>
            {addToken('Replace token')}
          </>
        ) : (
          <>
            <span className="flex-grow">
              Sign in to {org} to see {statuses(items.length)}
            </span>
            <a className={BUTTON} href={prUrl(repoRef, prId)} target="_blank" rel="noreferrer" aria-label={`Sign in to ${org}`}>
              Sign in
            </a>
            {addToken('Add a token')}
          </>
        )}
      </div>
    )
  })
}
