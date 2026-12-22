import { browser } from 'wxt/browser'
import { DEFAULT_REVIEW_BOTS } from '@/domain/bots'
import { DEFAULT_TEST_GLOBS } from '@/domain/globs'
import { DEFAULT_PROMPTS, type PromptPreset } from '@/domain/prompts'
import type { StatusKey } from '@/domain/prStatus'
import { FEATURE_GROUPS, type FeatureKey } from './features'

export interface Settings extends Record<FeatureKey, boolean> {
  /** Display names of review bots whose summary comments are noise. */
  reviewBots: string[]
  autoCloseBotSummaries: 'mine' | 'all' | 'off'
  testGlobs: string[]
  /** The state of the toolbar button that `hideTestsButton` shows. */
  hideTests: boolean
  /** The state of the toolbar button that `onlyMyChangesButton` shows. */
  hideOtherPrFiles: boolean
  prompts: PromptPreset[]
  /** The statuses that `prStatus` does not show. */
  hiddenStatuses: StatusKey[]
}

const ALL_ON = Object.fromEntries(FEATURE_GROUPS.flatMap(({ features }) => features.map(({ key }) => [key, true]))) as Record<FeatureKey, boolean>

export const DEFAULT_SETTINGS: Settings = {
  ...ALL_ON,
  reviewBots: DEFAULT_REVIEW_BOTS,
  autoCloseBotSummaries: 'mine',
  testGlobs: DEFAULT_TEST_GLOBS,
  hideTests: false,
  hideOtherPrFiles: false,
  prompts: DEFAULT_PROMPTS,
  hiddenStatuses: [],
}

/*
 * Each setting is JSON cut into parts, because chrome.storage.sync takes at most 8 KB per item:
 * `settings.<name>` holds the number of parts, `settings.<name>.0` and up hold the text. Each setting
 * has its own keys, so a page that saves one cannot undo what another page saved to a different one.
 */
export const PREFIX = 'settings.'
const ITEM_BYTES = 8192
const KEY_BYTES = 64
/** Chrome counts an item after escaping it, and one ASCII character can grow to six bytes (`<`). */
const PART_LENGTH = Math.floor((ITEM_BYTES - KEY_BYTES) / 6)

export type Stored = Record<string, unknown>

const partKey = (name: string, index: number) => `${PREFIX}${name}.${index}`

function toParts(value: unknown): string[] {
  const ascii = JSON.stringify(value).replace(/[^ -~]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`)
  return ascii.match(new RegExp(`.{1,${PART_LENGTH}}`, 'g'))!
}

/** Undefined when the setting was never saved, or while only some of its parts have arrived from another device. */
function fromParts(stored: Stored, name: string): unknown {
  const count = Number(stored[PREFIX + name] ?? 0)
  try {
    return JSON.parse(Array.from({ length: count }, (_, index) => stored[partKey(name, index)]).join(''))
  } catch {
    return undefined
  }
}

let lastRead: Stored = {}

export async function loadSettings(): Promise<Settings> {
  const stored: Stored = await browser.storage.sync.get(null)
  lastRead = stored
  const names = Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]
  return Object.fromEntries(names.map((name) => [name, fromParts(stored, name) ?? DEFAULT_SETTINGS[name]])) as unknown as Settings
}

/** Writes at once, with no read before it, so a save made while the page closes still lands. */
export async function saveSettings(change: Partial<Settings>): Promise<void> {
  const items: Stored = {}
  for (const [name, value] of Object.entries(change)) {
    const parts = toParts(value)
    items[PREFIX + name] = parts.length
    parts.forEach((part, index) => (items[partKey(name, index)] = part))
    // Parts left from a longer value are never read. Emptying them gives their space back.
    for (let index = parts.length; partKey(name, index) in lastRead; index++) items[partKey(name, index)] = ''
  }
  await browser.storage.sync.set(items)
}
