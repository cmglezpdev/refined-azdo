import { fibers } from './fibers'
import { closeFile, editorShownIn, showFile } from './fileView'
import { ATTR, CODE_EDITOR, DELETED_BLOCK, DIFF_CARD, FEED_ROW, FILE_ROW, TREE, type Push, type Requests } from './protocol'

/* Runs in the page's world. Keep it small: everything that can live in the content script should. */

interface FileRow {
  path: string
  isFolder?: boolean
  isSubmodule?: boolean
  thread?: unknown
  /** Flags of Azure DevOps' VersionControlChangeType. */
  changeType?: number
}

const ADD = 1

/** A tree has it as `data`, a table as `item`. The next element out holds all the rows, so what is above it is not about this one. */
function findFileRow(row: Element): FileRow | null {
  for (const { memoizedProps, stateNode } of fibers(row)) {
    if (stateNode instanceof Element && stateNode !== row) return null
    for (const value of [memoizedProps?.data, memoizedProps?.item]) {
      if (typeof (value as Partial<FileRow> | undefined)?.path === 'string') return value as FileRow
    }
  }
  return null
}

function describeFileRow(row: Element) {
  const file = findFileRow(row)
  setAttribute(row, ATTR.path, file?.path)
  setAttribute(row, ATTR.isFolder, file ? String(Boolean(file.isFolder)) : undefined)
  setAttribute(row, ATTR.isSubmodule, file?.isSubmodule ? 'true' : undefined)
  setAttribute(row, ATTR.isComment, file ? String(Boolean(file.thread)) : undefined)
  setAttribute(row, ATTR.isAdded, file && !file.thread && (file.changeType ?? 0) & ADD ? 'true' : undefined)
}

interface Changes {
  changesByPath: Record<string, { path: string; isFolder: boolean }>
}

const listed = new WeakMap<Element, Changes>()

function describeTree(tree: Element) {
  for (const { stateNode } of fibers(tree)) {
    const changes = (stateNode as { props?: { changes?: Partial<Changes> } } | null)?.props?.changes
    if (!changes?.changesByPath) continue
    if (listed.get(tree) === changes) return
    listed.set(tree, changes as Changes)
    const files = Object.values(changes.changesByPath).filter((change) => !change.isFolder)
    return setAttribute(tree, ATTR.files, JSON.stringify(files.map((file) => file.path)))
  }
}

interface ListComponent {
  state: { virtualize?: boolean; rowCount: number }
  setState(change: { virtualize: boolean; firstMaterialized?: number; lastMaterialized?: number }): void
}

function findList(element: HTMLElement): ListComponent | undefined {
  for (const { stateNode } of fibers(element)) {
    const list = stateNode as ListComponent | null
    if (typeof list?.state?.virtualize === 'boolean') return list
  }
}

function drawAllRows(element: HTMLElement) {
  const list = findList(element)
  if (list?.state.virtualize) list.setState({ virtualize: false, firstMaterialized: 0, lastMaterialized: list.state.rowCount - 1 })
}

const drawRowsInView = (element: HTMLElement) => findList(element)?.setState({ virtualize: true })

function loadMoreRows(list: HTMLElement) {
  for (const { memoizedProps } of fibers(list)) {
    const loadMore = memoizedProps?.loadMore as (() => void) | undefined
    if (loadMore) return loadMore()
  }
}

interface VoteSection {
  query: { groupByVote?: boolean }
  allPullRequests: { id: number }[]
  /** An observable array of the PRs that the list shows. */
  pullRequests: { value: { id: number }[] }
  tabInfo: { selectedTabId: { value: string }; setSelectedTab(id: string): void }
}

function findVoteSection(card: Element): VoteSection | undefined {
  for (const { memoizedProps } of fibers(card)) {
    const section = memoizedProps?.section as Partial<VoteSection> | undefined
    if (section?.query) return section.query.groupByVote ? (section as VoteSection) : undefined
  }
}

/** Only when the list differs, because each change draws the list again. */
function showEveryVote(card: HTMLElement) {
  const section = findVoteSection(card)
  if (!section) return
  const [all, shown] = [section.allPullRequests, section.pullRequests.value]
  if (all.length !== shown.length || all.some((pr, index) => pr.id !== shown[index]!.id)) section.pullRequests.value = all
}

function showVoteTab(card: HTMLElement) {
  const tabs = findVoteSection(card)?.tabInfo
  tabs?.setSelectedTab(tabs.selectedTabId.value)
}

interface Model {
  getLineCount(): number
  getLineContent(line: number): string
  getLineMaxColumn(line: number): number
}

interface CodeEditor {
  getModel(): Model | null
  deltaDecorations(old: string[], next: unknown[]): string[]
}

interface DiffEditor {
  getOriginalEditor(): CodeEditor
  getModifiedEditor(): CodeEditor
  getLineChanges(): { originalStartLineNumber: number; originalEndLineNumber: number }[] | null
}

type Props = Record<string, unknown>

interface Editor {
  /** The right side of a diff, or the only side. */
  right: CodeEditor
  diff: DiffEditor | null
  props: Props
}

function findEditor(element: Element): Editor | null {
  for (const { stateNode, memoizedProps } of fibers(element)) {
    const editor = (stateNode as { editor?: CodeEditor | DiffEditor } | null)?.editor
    if (!editor || !memoizedProps) continue
    return 'getModifiedEditor' in editor
      ? { right: editor.getModifiedEditor(), diff: editor, props: memoizedProps }
      : { right: editor, diff: null, props: memoizedProps }
  }
  return null
}

interface Version {
  path: string
  commit: string | undefined
}

function parseVersion(uri: string | undefined): Version | null {
  const match = /^inmemory:\/\/model\/git\/[^/]+\/GC([0-9a-f]{40})(\/.*)$/.exec(uri ?? '')
  return match ? { commit: match[1]!, path: decodeURI(match[2]!) } : null
}

/** The editor gets the left side as bare text. A component above it also knows which version that text is. */
function originalVersion(element: Element, text: unknown): Version | null {
  for (const { memoizedProps } of fibers(element)) {
    const original = memoizedProps?.originalContent as { content?: string; resourceUri?: string } | undefined
    if (original?.resourceUri && original.content === text) return parseVersion(original.resourceUri)
  }
  return null
}

function describeVersions(element: Element, right: Version | null, left: Version | null) {
  setAttribute(element, ATTR.path, right?.path)
  setAttribute(element, ATTR.commit, right?.commit)
  setAttribute(element, ATTR.originalPath, left?.path)
  setAttribute(element, ATTR.originalCommit, left?.commit)
}

function describeEditor(element: Element) {
  const editor = findEditor(element)
  const content = (editor?.props.modifiedContent ?? editor?.props.content) as { contentUri?: string } | undefined
  const model = editor?.right.getModel()
  // First, because the other side of the bridge watches the path and the commit, not this one.
  setAttribute(element, ATTR.lineCount, model ? String(countLines(model)) : undefined)
  describeVersions(element, model ? parseVersion(content?.contentUri) : null, editor?.diff ? originalVersion(element, editor.props.originalContent) : null)
  if (editor?.diff) describeDeletedBlocks(element, editor.diff)
}

/** As git counts: the line break at the end of the last line does not start another one. */
function countLines(model: Model): number {
  const count = model.getLineCount()
  return model.getLineContent(count) === '' ? count - 1 : count
}

/** An inline diff draws the deleted lines without their numbers. */
function describeDeletedBlocks(element: Element, diff: DiffEditor) {
  const blocks = [...element.querySelectorAll(DELETED_BLOCK)]
  if (blocks.every((block) => block.hasAttribute(ATTR.originalLine))) return
  const original = diff.getOriginalEditor().getModel()
  const deletions = (diff.getLineChanges() ?? []).filter((change) => change.originalEndLineNumber > 0)
  const matches =
    original !== null &&
    blocks.length === deletions.length &&
    blocks.every((block, index) => {
      const { originalStartLineNumber: start, originalEndLineNumber: end } = deletions[index]!
      const firstLine = block.children[0]?.textContent?.replaceAll('\u00a0', ' ').trim()
      return block.children.length === end - start + 1 && firstLine === original.getLineContent(start).replaceAll('\u00a0', ' ').trim()
    })
  blocks.forEach((block, index) => setAttribute(block, ATTR.originalLine, matches ? String(deletions[index]!.originalStartLineNumber) : undefined))
}

function describeDiffCard(element: Element) {
  for (const { memoizedProps } of fibers(element)) {
    const change = memoizedProps?.change as { path?: string; sourcePath?: string; commitId?: string } | undefined
    if (!change?.path) continue
    const base = /^GC([0-9a-f]{40})$/.exec(String(memoizedProps!.compareVersion))?.[1]
    describeVersions(element, { path: change.path, commit: change.commitId || undefined }, base ? { path: change.sourcePath || change.path, commit: base } : null)
    return
  }
}

interface FeedThread {
  id: number
  status: number
}

interface Iteration {
  id: number
  /** Bit flags. */
  reason: number
  author: { displayName: string }
  commits: { comment?: string }[]
  hasMoreCommits: boolean
}

interface FeedItem {
  itemModel?: { originalThread?: FeedThread }
  iteration?: Iteration
}

function findFeedItem(row: Element): FeedItem | undefined {
  for (const { memoizedProps, stateNode } of fibers(row)) {
    if (stateNode instanceof Element && stateNode !== row) return undefined
    const item = memoizedProps?.item as FeedItem | undefined
    if (item?.itemModel || item?.iteration) return item
  }
}

/** The same card also says that the target branch changed (16) or that conflicts were resolved (32). Those are no pushes. */
const NOT_A_PUSH = 16 | 32
const CARD_COMMITS = 5

function toPush({ id, reason, author, commits, hasMoreCommits }: Iteration): Push | undefined {
  if (reason & NOT_A_PUSH || commits.length === 0) return undefined
  const titles = commits.slice(0, CARD_COMMITS).map(({ comment = '' }) => comment.split('\n')[0]!)
  return { id, author: author.displayName, count: `${commits.length}${hasMoreCommits ? '+' : ''}`, titles }
}

/** Fixed, won't fix, closed and by design. The API gives these as words, the page as numbers. */
const RESOLVED = [2, 3, 4, 5]

function describeFeedRow(row: Element) {
  const item = findFeedItem(row)
  const thread = item?.itemModel?.originalThread
  const push = item?.iteration && toPush(item.iteration)
  setAttribute(row, ATTR.thread, thread && String(thread.id))
  setAttribute(row, ATTR.isResolved, thread && RESOLVED.includes(thread.status) ? 'true' : undefined)
  setAttribute(row, ATTR.push, push && JSON.stringify(push))
}

function setAttribute(element: Element, name: string, value: string | undefined) {
  if (value === undefined) element.removeAttribute(name)
  else if (element.getAttribute(name) !== value) element.setAttribute(name, value)
}

function describePage() {
  document.querySelectorAll(TREE).forEach(describeTree)
  document.querySelectorAll(FILE_ROW).forEach(describeFileRow)
  document.querySelectorAll(CODE_EDITOR).forEach(describeEditor)
  document.querySelectorAll(DIFF_CARD).forEach(describeDiffCard)
  document.querySelectorAll(FEED_ROW).forEach(describeFeedRow)
}

function on<K extends keyof Requests>(type: K, handle: (target: HTMLElement, detail: Requests[K]) => void) {
  document.addEventListener(type, (event) =>
    handle(event.target as HTMLElement, JSON.parse((event as CustomEvent<string>).detail) as Requests[K]),
  )
}

const marks = new WeakMap<object, string[]>()

function markLines(target: HTMLElement, { className, lines }: Requests['azx:mark-lines']) {
  const editor = findEditor(target)?.right
  if (!editor) return
  const decorations = lines.map((line) => ({
    range: { startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 1 },
    options: { isWholeLine: true, linesDecorationsClassName: className },
  }))
  marks.set(editor, editor.deltaDecorations(marks.get(editor) ?? [], decorations))
}

const reserved = new WeakMap<HTMLElement, { editor: CodeEditor; ids: string[] }>()

function editorOn(target: HTMLElement, side: 'left' | 'right'): CodeEditor | undefined {
  const found = findEditor(target)
  if (!found) return editorShownIn(target) as CodeEditor | undefined
  return side === 'left' ? found.diff?.getOriginalEditor() : found.right
}

/** An empty decoration at the end of the line, as wide as the CSS variable says. Monaco counts it in the line's width. */
function reserveLineEnd(target: HTMLElement, request: Requests['azx:reserve-line-end']) {
  const old = reserved.get(target)
  old?.editor.deltaDecorations(old.ids, [])
  reserved.delete(target)
  const editor = request && editorOn(target, request.side)
  const model = editor?.getModel()
  if (!request || !editor || !model) return
  target.style.setProperty('--azx-line-end', `${request.width}px`)
  const end = model.getLineMaxColumn(request.line)
  const range = { startLineNumber: request.line, startColumn: end, endLineNumber: request.line, endColumn: end }
  reserved.set(target, { editor, ids: editor.deltaDecorations([], [{ range, options: { afterContentClassName: 'azx-line-end' } }]) })
}

export function startPageBridge() {
  on('azx:mark-lines', markLines)
  on('azx:draw-all-rows', drawAllRows)
  on('azx:draw-rows-in-view', drawRowsInView)
  on('azx:load-more-rows', loadMoreRows)
  on('azx:show-every-vote', showEveryVote)
  on('azx:show-vote-tab', showVoteTab)
  on('azx:show-file', showFile)
  on('azx:close-file', closeFile)
  on('azx:reserve-line-end', reserveLineEnd)
  let scheduled = false
  new MutationObserver(() => {
    if (scheduled) return
    scheduled = true
    requestAnimationFrame(() => {
      scheduled = false
      describePage()
    })
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['aria-rowindex', 'data-uri'] })
  describePage()
}
