import vercel from '../../vercel.json' with { type: 'json' }

/** Vercel serves the store's update check under this path, because the store does not allow requests from other sites. */
export const { source: STORE_VERSION_PATH, destination: STORE_VERSION_URL } = vercel.rewrites[0]!

/** The version in the store's update check, the same answer Chrome reads to update the extension. */
export const parseStoreVersion = (xml: string): string | null =>
  /<updatecheck\b[^>]*\bversion="(\d+(?:\.\d+)+)"/.exec(xml)?.[1] ?? null

export async function fetchStoreVersion(url: string): Promise<string | null> {
  try {
    const response = await fetch(url)
    return response.ok ? parseStoreVersion(await response.text()) : null
  } catch {
    return null
  }
}
