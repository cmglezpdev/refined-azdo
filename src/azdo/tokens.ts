import { browser } from 'wxt/browser'
import { parseOrg } from './org'

/**
 * A personal access token that reads one organization when the sign-in there has expired. Only the service
 * worker and the settings page read one. It stays in `storage.local`, so it never syncs to another device.
 */
export interface OrgToken {
  token: string
  /** The display name of the account that the token belongs to, when the settings page checked it. */
  account: string
  /** ISO date. */
  addedOn: string
}

/** Each organization has its own key, so saving one never writes over another. */
const PREFIX = 'org-token:'
const keyOf = (org: string) => PREFIX + org.toLowerCase()

const isOrgToken = (value: unknown): value is OrgToken => {
  const { token, account, addedOn } = (value ?? {}) as Partial<OrgToken>
  return typeof token === 'string' && typeof account === 'string' && typeof addedOn === 'string'
}

/** By organization name, in lowercase. */
export async function loadTokens(): Promise<Map<string, OrgToken>> {
  const stored = await browser.storage.local.get(null)
  return new Map(
    Object.entries(stored).flatMap(([key, value]) => (key.startsWith(PREFIX) && isOrgToken(value) ? [[key.slice(PREFIX.length), value]] : [])),
  )
}

export async function tokenFor(orgUrl: string): Promise<string | null> {
  const org = parseOrg(orgUrl)
  if (!org) return null
  const key = keyOf(org.name)
  const value = (await browser.storage.local.get(key))[key]
  return isOrgToken(value) ? value.token : null
}

/** Replaces the organization's token, if it had one. */
export const saveToken = (org: string, entry: OrgToken) => browser.storage.local.set({ [keyOf(org)]: entry })

export const removeToken = (org: string) => browser.storage.local.remove(keyOf(org))

export const onTokensChanged = (listener: () => void) => {
  const onChanged = (changes: Record<string, unknown>) => {
    if (Object.keys(changes).some((key) => key.startsWith(PREFIX))) listener()
  }
  browser.storage.local.onChanged.addListener(onChanged)
  return () => browser.storage.local.onChanged.removeListener(onChanged)
}

/*
 * A content script cannot open an extension page, so it asks the service worker to open the settings page on the
 * form for one organization. The address names the organization after `#token=`.
 */
interface OpenForm {
  type: 'azx:open-token-form'
  orgUrl: string
}

const HASH = '#token='

/** The organization address that the settings page was opened for, or null. */
export const orgUrlInHash = (hash: string) => (hash.startsWith(HASH) ? decodeURIComponent(hash.slice(HASH.length)) : null)

export const openTokenForm = (orgUrl: string) => void browser.runtime.sendMessage<OpenForm>({ type: 'azx:open-token-form', orgUrl })

export function answerOpenTokenForm() {
  browser.runtime.onMessage.addListener((message: unknown) => {
    const { type, orgUrl } = (message ?? {}) as Partial<OpenForm>
    if (type === 'azx:open-token-form' && parseOrg(orgUrl ?? '')) void showTokenForm(orgUrl!)
  })
}

/** In the settings tab that is open, or in a new one. */
async function showTokenForm(orgUrl: string) {
  const page = browser.runtime.getURL('/options.html')
  const url = page + HASH + encodeURIComponent(orgUrl)
  const tabs = await browser.runtime.getContexts({ contextTypes: ['TAB'] })
  const open = tabs.find(({ documentUrl }) => documentUrl?.startsWith(page))
  if (!open) return void (await browser.tabs.create({ url }))
  await browser.tabs.update(open.tabId, { url, active: true })
  await browser.windows.update(open.windowId, { focused: true })
}
