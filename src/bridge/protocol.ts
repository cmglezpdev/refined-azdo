/**
 * The content script cannot see the page's JavaScript, only its DOM. A small script in the page's own
 * world reads what the DOM lacks and writes it there as attributes. Requests go the other way as DOM
 * events whose `detail` is a JSON string, because objects do not cross between the two worlds.
 */
export const ATTR = {
  /** On a row of a file tree or file table: the repo path of its file or folder. Elsewhere: see `commit`. */
  path: 'data-azx-path',
  isFolder: 'data-azx-folder',
  /** On a row for a submodule. It looks like a folder, but it changes, hides and opens like a file. */
  isSubmodule: 'data-azx-submodule',
  /** On a tree row that shows a comment. Its path is the file above it. */
  isComment: 'data-azx-comment',
  /** On a row of a file tree: the change adds the file. */
  isAdded: 'data-azx-added',
  /** On the changed-files tree: a JSON list of the files in it, with those it has not drawn yet. */
  files: 'data-azx-files',
  /**
   * With `path`, the version on the right side of a diff editor or diff card, or the only version of a file
   * editor or file view. Missing when the page does not say which commit it shows.
   */
  commit: 'data-azx-commit',
  /** The version on the left side of a diff editor or diff card. */
  originalPath: 'data-azx-original-path',
  originalCommit: 'data-azx-original-commit',
  /** On a code editor: how many lines its right side or only version has. */
  lineCount: 'data-azx-lines',
  /** On a block of deleted lines in an inline diff: the line number of its first line on the left side. */
  originalLine: 'data-azx-original-line',
  /** On a row of the overview's feed that shows a comment thread: its id. */
  thread: 'data-azx-thread',
  /** On such a row, when the thread is resolved, closed, won't fix or by design. */
  isResolved: 'data-azx-resolved',
  /** On a row of the feed that shows pushed commits: a `Push` as JSON. */
  push: 'data-azx-push',
} as const

export interface Push {
  /** The number in the timeline. */
  id: number
  author: string
  /** As the page shows it: `100+` when the page did not load them all. */
  count: string
  /** The titles of the commits in the card, which are at most 5. */
  titles: string[]
}

export const PR_LIST = '.repos-pr-list'
export const TREE = '.repos-changes-explorer-tree'
export const TREE_ROW = `${TREE} tr[role=row]`
/** A row for a file or folder in any tree, or in the table of Repos > Files. The trees of a commit and of two branches have the role `treeitem`. */
export const FILE_ROW = '.repos-file-explorer-tree tr:is([role=row], [role=treeitem]), .repos-files-hub-page tbody tr[role=row]'
/** Any editor of the Files tab. Azure DevOps shows an added or deleted file in a plain editor, not a diff. */
export const CODE_EDITOR = '.vss-base-editor:has(> .monaco-diff-editor, > .monaco-editor)'
/** One file in the list of all changed files. */
export const DIFF_CARD = '.repos-summary-header'
export const DELETED_BLOCK = '.editor.modified .view-zones > .view-lines.line-delete'
/** The list of comments and pushes on the overview. */
export const FEED = '.activity-feed-list'
/** Direct children only, because the card of a push holds a table with rows of its own. */
export const FEED_ROW = `${FEED} > tbody > .bolt-timeline-row`
/** Our own read-only editor for a file the PR did not change. Carries ATTR.path and ATTR.commit. */
export const FILE_VIEW = '.azx-file-view'

export interface Requests {
  /** Sent to a code editor. Replaces the marked lines on its right side. */
  'azx:mark-lines': { className: string; lines: number[] }
  /** Sent to a native list or tree. Makes it draw every row, because it leaves gaps when some are hidden. */
  'azx:draw-all-rows': null
  /** Sent to a list that draws every row. Makes it draw only the rows in view again, as it did at first. */
  'azx:draw-rows-in-view': null
  /**
   * Sent to a PR list whose last row is loading. The page loads more when it draws that row, but drops the
   * request when the last one was under 5 seconds ago, and never asks again.
   */
  'azx:load-more-rows': null
  /**
   * Sent to a section of the PR list that Azure DevOps splits into tabs by the user's vote. Shows the PRs of
   * every tab in one list. Send it again when the page changes, because a reload puts the tab's PRs back.
   */
  'azx:show-every-vote': null
  /** Sent to such a section. Shows only the PRs of its selected tab again. */
  'azx:show-vote-tab': null
  /** Sent to an empty element. Shows a read-only editor in it, or replaces the one it has. */
  'azx:show-file': { path: string; text: string }
  /** Sent to an element that shows a file. Frees the editor. */
  'azx:close-file': null
  /**
   * Sent to a code editor or file view. Widens the end of one line by `width` pixels, so the editor scrolls far
   * enough to show what we draw there. Null gives the room back.
   */
  'azx:reserve-line-end': { side: 'left' | 'right'; line: number; width: number } | null
}

export const send = <K extends keyof Requests>(target: Element, type: K, detail: Requests[K]) =>
  target.dispatchEvent(new CustomEvent(type, { detail: JSON.stringify(detail), bubbles: true }))
