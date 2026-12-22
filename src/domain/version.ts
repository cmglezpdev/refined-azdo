export interface Release {
  version: string
  url: string
}

/** Compares dot-separated numbers. A build ahead of the latest release is not behind it. */
export function isNewer(latest: string, current: string): boolean {
  const a = latest.split('.').map(Number)
  const b = current.split('.').map(Number)
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0)
    if (difference !== 0) return difference > 0
  }
  return false
}

const TAG = /^v?(\d+(?:\.\d+)*)$/

/** The answer of GitHub's latest release endpoint, or null when it is not one we can offer. */
export function parseRelease(json: unknown): Release | null {
  const { tag_name, html_url } = (json ?? {}) as { tag_name?: unknown; html_url?: unknown }
  const version = typeof tag_name === 'string' ? TAG.exec(tag_name)?.[1] : undefined
  if (!version || typeof html_url !== 'string' || !html_url.startsWith('https://github.com/')) return null
  return { version, url: html_url }
}
