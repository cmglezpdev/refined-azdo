import { browser } from 'wxt/browser'
import { openSettingsAt } from '@/app/settingsTab'
import { parseOrg } from './org'

/** A personal access token that reads one organization when the sign-in there has expired. */
export interface OrgToken {
  token: string
  /** The display name of the account that the token belongs to, when the settings page checked it. */
  account: string
  /** ISO date. */
  addedOn: string
}

/*
 * The tokens are in the extension's own IndexedDB. Only the service worker and the settings page can open it. A
 * content script can read all of `storage.local`, so a page that breaks out of its sandbox could too.
 */
const DATABASE = 'org-tokens'
const STORE = 'tokens'

const openDatabase = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

async function inStore<T>(mode: IDBTransactionMode, ask: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await openDatabase()
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode)
      const request = ask(transaction.objectStore(STORE))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    database.close()
  }
}

/** By organization name, in lowercase. */
export async function loadTokens(): Promise<Map<string, OrgToken>> {
  const [names, entries] = await Promise.all([
    inStore('readonly', (store) => store.getAllKeys()),
    inStore<OrgToken[]>('readonly', (store) => store.getAll()),
  ])
  return new Map(entries.map((entry, index) => [String(names[index]), entry]))
}

export async function tokenFor(orgUrl: string): Promise<string | null> {
  const org = parseOrg(orgUrl)
  if (!org) return null
  const entry = await inStore<OrgToken | undefined>('readonly', (store) => store.get(org.name.toLowerCase()))
  return entry?.token ?? null
}

/** Replaces the organization's token, if it had one. */
export const saveToken = (org: string, entry: OrgToken) => inStore('readwrite', (store) => store.put(entry, org.toLowerCase()))

export const removeToken = (org: string) => inStore('readwrite', (store) => store.delete(org.toLowerCase()))

const HASH = '#token='

/** The organization address that the settings page was opened for, or null. */
export const orgUrlInHash = (hash: string) => (hash.startsWith(HASH) ? decodeURIComponent(hash.slice(HASH.length)) : null)

export const openTokenForm = (orgUrl: string) => openSettingsAt(HASH + encodeURIComponent(orgUrl))
