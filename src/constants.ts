/*
 * Values that several layers share, or that name something outside the code. A value that one file uses stays
 * in that file. `wxt.config.ts` imports this file without the `@/` alias, so it imports nothing.
 */

/** Where the extension runs. The manifest and both content scripts match these. */
export const HOSTS = ['https://dev.azure.com/*', 'https://*.visualstudio.com/*']

export const GITHUB_REPO = 'cmglezpdev/refined-azdo'

/** Attributes that the content script puts on the page's own elements, for our CSS. `ATTR` holds those the page script writes. */
export const MARK = {
  /** On a row of a native list or tree that a feature hides. React owns the row, so features only set this, and CSS does the rest. */
  hidden: 'data-azx-hidden',
  /** The name of a Material icon to show. CSS draws it with the properties of `iconImages`. */
  icon: 'data-azx-icon',
  /** On the root element: whether the page's background is light or dark, because some icons only show on one of them. */
  background: 'data-azx-background',
  /** On a file name in the changed-files tree: the text and kind of the tag after it. */
  tag: 'data-azx-tag',
  tagKind: 'data-azx-tag-kind',
  /** On the root element while new files show their name in blue. The page owns the rows, so CSS does the rest. */
  colorNewFiles: 'data-azx-color-new-files',
} as const

export const SECOND = 1000
export const MINUTE = 60 * SECOND
export const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR
