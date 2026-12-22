import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useToast } from '@/app/toast'
import { canReadCode, getMe, TokenRejected } from '@/azdo/client'
import { loadTokens, orgUrlInHash, removeToken, saveToken, type OrgToken } from '@/azdo/tokens'
import { parseOrg } from '@/azdo/org'

type Check = { kind: 'idle' } | { kind: 'checking' } | { kind: 'saved'; account: string } | { kind: 'failed'; message: string }

function useTokens() {
  const [tokens, setTokens] = useState<Map<string, OrgToken> | null>(null)
  const reload = useCallback(async () => setTokens(await loadTokens()), [])
  useEffect(() => void reload(), [reload])
  return { tokens, reload }
}

export function Tokens() {
  const id = useId()
  const toast = useToast()
  const { tokens, reload } = useTokens()
  const [address, setAddress] = useState('')
  const [token, setToken] = useState('')
  const [check, setCheck] = useState<Check>({ kind: 'idle' })
  const section = useRef<HTMLElement>(null)
  const tokenField = useRef<HTMLInputElement>(null)
  const org = parseOrg(address)

  // The sign-in line of Waiting on opens this page on the form for one organization.
  useEffect(() => {
    const show = () => {
      const asked = orgUrlInHash(location.hash)
      if (asked === null) return
      // Cleared, so the same link changes the hash again next time.
      history.replaceState(null, '', location.pathname)
      setAddress(asked)
      setToken('')
      setCheck({ kind: 'idle' })
      section.current?.scrollIntoView({ block: 'start' })
      tokenField.current?.focus()
    }
    show()
    addEventListener('hashchange', show)
    return () => removeEventListener('hashchange', show)
  }, [])

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!org) return setCheck({ kind: 'failed', message: 'Enter the address of an organization, such as https://dev.azure.com/name.' })
    const typed = token.trim()
    setCheck({ kind: 'checking' })
    try {
      const me = await getMe(org.url, typed)
      if (!me) throw new TokenRejected()
      if (!(await canReadCode(org.url, typed))) {
        const message = 'This token cannot read pull requests. Create one with the scope Code (Read). Nothing was saved.'
        return setCheck({ kind: 'failed', message })
      }
      await saveToken(org.name, { token: typed, account: me.name, addedOn: new Date().toISOString() })
      await reload()
      setToken('')
      setCheck({ kind: 'saved', account: me.name })
    } catch (error) {
      const message =
        error instanceof TokenRejected
          ? `${org.name} turned down this token. Check that you created it in ${org.name} and that it has not expired. Nothing was saved.`
          : `Could not check the token. ${error instanceof Error ? error.message : String(error)}`
      setCheck({ kind: 'failed', message })
    }
  }

  const remove = (name: string, entry: OrgToken) => {
    void removeToken(name).then(reload)
    toast({ text: `Removed the token for ${name}`, action: { label: 'Undo', run: () => void saveToken(name, entry).then(reload) } })
  }

  return (
    <section ref={section} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>Organization tokens</h2>
      <p className="hint">
        Waiting on reads pull requests of other organizations with your sign-in there. When that sign-in expires, it shows "Sign in" instead
        of their status. A read-only token for an organization reads them without a sign-in. With no token, nothing changes.
      </p>
      {tokens && tokens.size > 0 && (
        <ul className="tokens" aria-label="Saved tokens">
          {[...tokens].sort(([a], [b]) => a.localeCompare(b)).map(([name, entry]) => (
            <li key={name} aria-label={name}>
              <span>
                {name}
                <span className="hint">
                  {entry.account} · added {new Date(entry.addedOn).toLocaleDateString()}
                </span>
              </span>
              <button type="button" className="button" onClick={() => remove(name, entry)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="token-form" onSubmit={(event) => void save(event)}>
        <div className="field">
          <label htmlFor={`${id}-org`}>Organization URL</label>
          <input
            id={`${id}-org`}
            type="text"
            placeholder="https://dev.azure.com/name"
            spellCheck={false}
            required
            value={address}
            onChange={(event) => {
              setAddress(event.target.value)
              setCheck({ kind: 'idle' })
            }}
          />
        </div>
        {org && (
          <p className="hint">
            <a href={`${org.url}/_usersSettings/tokens`} target="_blank" rel="noreferrer">
              Create a token in {org.name}
            </a>{' '}
            with Name <code>Refined AzDO</code>, Organization <code>{org.name}</code>, a short Expiration such as 90 days, and Scopes{' '}
            <em>Custom defined</em> with only <em>Code (Read)</em>. Refined AzDO uses it only to read the status of pull requests in this
            organization when you are on a page of another one.
          </p>
        )}
        <div className="field">
          <label htmlFor={`${id}-token`}>Token</label>
          <input
            ref={tokenField}
            id={`${id}-token`}
            type="password"
            autoComplete="off"
            spellCheck={false}
            required
            value={token}
            onChange={(event) => {
              setToken(event.target.value)
              setCheck({ kind: 'idle' })
            }}
          />
          <p className="hint">The token stays in this browser. It is never synced to your other devices.</p>
        </div>
        <button type="submit" className="button" disabled={check.kind === 'checking'}>
          Check and save
        </button>
        <p className="status" role="status" data-kind={check.kind}>
          {check.kind === 'checking' && 'Checking…'}
          {check.kind === 'saved' && `Works, signed in as ${check.account}`}
          {check.kind === 'failed' && check.message}
        </p>
      </form>
    </section>
  )
}
