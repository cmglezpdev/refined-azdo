import { Fragment, useId, useState, type ReactNode } from 'react'
import { FEATURE_GROUPS } from '@/app/features'
import { DEFAULT_SETTINGS, type Settings } from '@/app/settings'
import { installedVersion, updatedByStore } from '@/app/updates'
import { GITHUB_REPO } from '@/constants'
import { STATUSES } from '@/domain/prStatus'
import { Changelog } from './Changelog'
import { Prompts } from './Prompts'
import { Tokens } from './Tokens'
import { UpdateBanner } from './UpdateBanner'
import { UpdateCheck } from './UpdateCheck'
import { useDraft, type SaveStatus } from './useDraft'

const AUTO_CLOSE: { value: Settings['autoCloseBotSummaries']; label: string; hint: string }[] = [
  { value: 'mine', label: 'Only on my pull requests', hint: 'On the pull requests you created.' },
  { value: 'all', label: 'On every pull request I open', hint: 'Also on pull requests from other people.' },
  { value: 'off', label: 'Off', hint: 'Bot comments stay open.' },
]

const FROM_STORE = updatedByStore()
const GROUPS = FROM_STORE
  ? FEATURE_GROUPS.map((group) => ({ ...group, features: group.features.filter(({ githubOnly }) => !githubOnly) })).filter(({ features }) => features.length)
  : FEATURE_GROUPS
const SOURCE = FROM_STORE
  ? { name: 'the Chrome Web Store', url: 'https://chromewebstore.google.com/detail/jibefoecmllkdbgnmodladeepcpbjbfd' }
  : { name: 'GitHub', url: `https://github.com/${GITHUB_REPO}/releases` }

export function Options() {
  const { settings, status, change } = useDraft()
  if (!settings) return null
  return (
    <main>
      <header>
        <div className="title">
          <img src={settings.orangeIcon && !FROM_STORE ? '/icon-dev-128.png' : '/icon-128.png'} alt="" width={40} height={40} />
          <div>
            <div className="title-line">
              <h1>Refined AzDO</h1>
              <span className="hint">
                Version {installedVersion()} from{' '}
                <a className="link" href={SOURCE.url} target="_blank" rel="noreferrer">
                  {SOURCE.name}
                </a>
              </span>
            </div>
            {(FROM_STORE || settings.updateCheck) && <UpdateCheck />}
          </div>
        </div>
        <Status status={status} />
      </header>

      <UpdateBanner enabled={settings.updateCheck} />

      {GROUPS.map(({ title, features }) => (
        <Section key={title} title={title}>
          <div className="features">
            {features
              .filter(({ needs }) => !needs || settings[needs])
              .map(({ key, label, hint, needs }) => (
                <Fragment key={key}>
                  <label className={needs ? 'choice nested' : 'choice'}>
                    <input type="checkbox" checked={settings[key]} onChange={(event) => change({ [key]: event.target.checked })} />
                    <span>
                      {label}
                      <span className="hint">{hint}</span>
                    </span>
                  </label>
                  {key === 'prStatus' && settings.prStatus && (
                    <fieldset className="nested">
                      <legend>Statuses to show</legend>
                      <p className="hint">A row whose status is off shows no icon.</p>
                      {STATUSES.map((status) => (
                        <label key={status.key} className="choice">
                          <input
                            type="checkbox"
                            checked={!settings.hiddenStatuses.includes(status.key)}
                            onChange={(event) =>
                              change({
                                hiddenStatuses: event.target.checked
                                  ? settings.hiddenStatuses.filter((key) => key !== status.key)
                                  : [...settings.hiddenStatuses, status.key],
                              })
                            }
                          />
                          <span>{status.label}</span>
                        </label>
                      ))}
                    </fieldset>
                  )}
                  {key === 'hideTestsButton' && settings.hideTestsButton && (
                    <div className="nested">
                      <ListField
                        label="Test files"
                        hint={
                          <>
                            One pattern per line. <code>**</code> matches any folders, <code>*</code> any part of a name.
                          </>
                        }
                        value={settings.testGlobs}
                        defaults={DEFAULT_SETTINGS.testGlobs}
                        code
                        onChange={(testGlobs) => change({ testGlobs })}
                      />
                    </div>
                  )}
                </Fragment>
              ))}
          </div>
        </Section>
      ))}

      <Section title="Review bots">
        <ListField
          label="Bot names"
          hint="One display name per line, as Azure DevOps shows it."
          value={settings.reviewBots}
          onChange={(reviewBots) => change({ reviewBots })}
        />
        <fieldset>
          <legend>Close bot summary comments</legend>
          <p className="hint">Closes a bot's "I reviewed this" and summary comments. Never closes a finding.</p>
          {AUTO_CLOSE.map(({ value, label, hint }) => (
            <label key={value} className="choice">
              <input
                type="radio"
                name="auto-close"
                checked={settings.autoCloseBotSummaries === value}
                onChange={() => change({ autoCloseBotSummaries: value })}
              />
              <span>
                {label}
                <span className="hint">{hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
      </Section>

      <Prompts prompts={settings.prompts} onChange={(prompts) => change({ prompts })} />

      <Tokens />

      <Changelog />
    </main>
  )
}

const STATUS_TEXT = { idle: '', saving: 'Saving…', saved: 'Saved' }

const Status = ({ status }: { status: SaveStatus }) => (
  <p className="status" role="status" data-kind={status.kind}>
    {status.kind === 'failed' ? `Not saved. ${status.message}` : STATUS_TEXT[status.kind]}
  </p>
)

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section>
    <h2>{title}</h2>
    {children}
  </section>
)

const toLines = (text: string) => text.split('\n').map((line) => line.trim()).filter(Boolean)

interface ListFieldProps {
  label: string
  hint: ReactNode
  value: string[]
  defaults?: string[]
  code?: boolean
  onChange: (value: string[]) => void
}

function ListField({ label, hint, value, defaults, code, onChange }: ListFieldProps) {
  const id = useId()
  const [typed, setTyped] = useState('')
  const saved = value.join('\n')
  // Blank lines and spaces are not saved, but must not vanish while the user types.
  const text = toLines(typed).join('\n') === saved ? typed : saved
  return (
    <div className="field">
      <div className="field-header">
        <label htmlFor={id}>{label}</label>
        {defaults && defaults.join('\n') !== saved && (
          <button type="button" className="link" onClick={() => onChange(defaults)}>
            Reset to defaults
          </button>
        )}
      </div>
      <p className="hint" id={`${id}-hint`}>
        {hint}
      </p>
      <textarea
        id={id}
        aria-describedby={`${id}-hint`}
        className={code ? 'code' : undefined}
        rows={2}
        spellCheck={false}
        value={text}
        onChange={(event) => {
          setTyped(event.target.value)
          onChange(toLines(event.target.value))
        }}
      />
    </div>
  )
}
