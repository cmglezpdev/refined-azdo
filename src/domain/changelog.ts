import { isNewer } from './version'

export interface Note {
  /** The scope of the commit, such as `pr-list`, or empty. */
  area: string
  text: string
}

export interface Entry {
  version: string
  /** As release-please writes it, `2026-12-22`. */
  date: string
  features: Note[]
  fixes: Note[]
}

const VERSION = /^## \[?(\d+(?:\.\d+)*)\]?(?:\([^)]*\))? \((\d{4}-\d\d-\d\d)\)/
const SECTION = /^### (.+)$/
const LISTS: Record<string, 'features' | 'fixes'> = { Features: 'features', 'Bug Fixes': 'fixes' }
/** `* **scope:** text ([#27](…)) ([e496b48](…))`, where the scope and the links are optional. */
const NOTE = /^\* (?:\*\*([^*]+):\*\* )?(.+?)(?: \(\[[^\]]*\]\([^)]*\)\))*$/

/** The entries of the CHANGELOG.md that release-please writes, newest first. Other sections are left out. */
export function parseChangelog(markdown: string): Entry[] {
  const entries: Entry[] = []
  let list: Note[] | null = null
  for (const line of markdown.split('\n')) {
    const version = VERSION.exec(line)
    if (version) {
      entries.push({ version: version[1]!, date: version[2]!, features: [], fixes: [] })
      list = null
      continue
    }
    const section = SECTION.exec(line)
    if (section) {
      const key = LISTS[section[1]!.trim()]
      list = key ? (entries.at(-1)?.[key] ?? null) : null
      continue
    }
    const note = list ? NOTE.exec(line.trim()) : null
    if (!list || !note) continue
    const parsed = { area: note[1] ?? '', text: note[2]!.charAt(0).toUpperCase() + note[2]!.slice(1) }
    // Two commits with the same message are one note.
    if (!list.some(({ area, text }) => area === parsed.area && text === parsed.text)) list.push(parsed)
  }
  return entries
}


/** The entries after the version whose notes the user saw last, up to the installed one. */
export const entriesSince = (entries: Entry[], lastSeen: string, installed: string) =>
  entries.filter(({ version }) => isNewer(version, lastSeen) && !isNewer(version, installed))
