/** An Azure DevOps organization. `url` is where to call it, on the host that the address used. */
export interface Org {
  name: string
  url: string
}

/**
 * The organization of an address on `dev.azure.com/<org>` or `<org>.visualstudio.com`, with or without a path
 * after it. Null for any other address. People paste from the address bar, so `https://` may be missing.
 */
export function parseOrg(address: string): Org | null {
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(address.trim()) ? address.trim() : `https://${address.trim()}`)
  } catch {
    return null
  }
  if (url.hostname === 'dev.azure.com') {
    const name = /^\/([\w-]+)(?:\/|$)/.exec(url.pathname)?.[1]
    return name ? { name, url: `https://dev.azure.com/${name}` } : null
  }
  const name = /^([\w-]+)\.visualstudio\.com$/.exec(url.hostname)?.[1]
  return name ? { name, url: `https://${url.hostname}` } : null
}
