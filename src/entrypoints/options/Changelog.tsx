import { useEffect, useRef } from 'react'
import { CHANGELOG } from '@/app/changelog'
import { installedVersion } from '@/app/updates'
import type { Note } from '@/domain/changelog'
import { isNewer } from '@/domain/version'

const AREAS: Record<string, string> = {
  blame: 'Blame',
  'file-icons': 'Icons',
  'pr-files': 'Files',
  'pr-list': 'Pull requests',
  'pr-page': 'Pull request',
  prompts: 'Prompts',
  settings: 'Settings',
  updates: 'Updates',
  'waiting-on': 'Waiting on',
  'work-items': 'Work items',
}

const HASH = '#changelog'
const formatDate = (date: string) => new Date(date).toLocaleDateString('en', { dateStyle: 'long', timeZone: 'UTC' })

/** The notes of the installed version, open, and of the older ones, folded. */
export function Changelog() {
  const section = useRef<HTMLElement>(null)
  const installed = installedVersion()
  const entries = CHANGELOG.filter(({ version }) => !isNewer(version, installed))

  // The toast after an update opens this page here.
  useEffect(() => {
    const show = () => {
      if (location.hash !== HASH) return
      history.replaceState(null, '', location.pathname)
      section.current?.scrollIntoView({ block: 'start' })
    }
    show()
    addEventListener('hashchange', show)
    return () => removeEventListener('hashchange', show)
  }, [])

  return (
    <section ref={section} id="changelog" aria-labelledby="changelog-title">
      <h2 id="changelog-title">What's new</h2>
      <div className="changelog">
        {entries.map(({ version, date, features, fixes }, index) => (
          <details key={version} open={index === 0}>
            <summary>
              Version {version} <span className="hint">{formatDate(date)}</span>
            </summary>
            <Notes title="New" notes={features} />
            <Notes title="Fixed" notes={fixes} />
          </details>
        ))}
      </div>
    </section>
  )
}

function Notes({ title, notes }: { title: string; notes: Note[] }) {
  if (!notes.length) return null
  return (
    <>
      <h3>{title}</h3>
      <ul>
        {notes.map(({ area, text }) => (
          <li key={area + text}>
            {area && <span className="area">{AREAS[area] ?? area}</span>}
            {text}
          </li>
        ))}
      </ul>
    </>
  )
}
