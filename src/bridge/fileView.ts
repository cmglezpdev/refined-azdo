import { fibers } from './fibers'
import { TREE, type Requests } from './protocol'

/* Runs in the page's world, next to the page's own Monaco. That build is from 2020, so only its old API is here. */

interface Disposable {
  dispose(): void
}

interface Editor extends Disposable {
  layout(): void
  getDomNode(): HTMLElement | null
}

interface Monaco {
  Uri: { from(parts: { scheme: string; path: string; query: string }): unknown }
  editor: {
    create(element: HTMLElement, options: Record<string, unknown>): Editor
    createModel(text: string, language: string | undefined, uri: unknown): Disposable
    setTheme(name: string): void
  }
}

const pageMonaco = () => {
  const { monaco } = window as { monaco?: Partial<Monaco> }
  return monaco?.editor && monaco.Uri ? (monaco as Monaco) : undefined
}

const shown = new WeakMap<HTMLElement, () => void>()
const editors = new WeakMap<HTMLElement, Editor>()

export const editorShownIn = (target: HTMLElement): unknown => editors.get(target)
let views = 0

export function showFile(target: HTMLElement, { path, text }: Requests['azx:show-file']) {
  closeFile(target)
  const monaco = pageMonaco()
  shown.set(target, monaco ? showEditor(monaco, target, path, text) : showPlainText(target, path, text))
}

export function closeFile(target: HTMLElement) {
  shown.get(target)?.()
  shown.delete(target)
}

function showEditor(monaco: Monaco, target: HTMLElement, path: string, text: string): () => void {
  // Monaco picks the language from the path. The query keeps the URI apart from any other open copy.
  const model = monaco.editor.createModel(text, undefined, monaco.Uri.from({ scheme: 'azx', path, query: String(views++) }))
  const editor = monaco.editor.create(target, {
    model,
    readOnly: true,
    minimap: { enabled: false },
    scrollBeyondLastLine: false,
    mouseWheelZoom: true,
    lineNumbersMinChars: 4,
    renderValidationDecorations: 'off',
  })
  editors.set(target, editor)
  const followTheme = () => matchPageTheme(monaco, editor)
  followTheme()
  const themes = new MutationObserver(followTheme)
  themes.observe(document.head, { childList: true, subtree: true, characterData: true })
  const size = new ResizeObserver(() => editor.layout())
  size.observe(target)
  return () => {
    editors.delete(target)
    themes.disconnect()
    size.disconnect()
    editor.dispose()
    model.dispose()
  }
}

/** The theme is shared by every editor. The page sets it with its first own editor, which may not exist yet. */
function matchPageTheme(monaco: Monaco, editor: Editor) {
  const dark = isDark(getComputedStyle(document.body).getPropertyValue('--background-color'))
  const editorIsDark = !editor.getDomNode()?.classList.contains('vs')
  if (dark !== editorIsDark) monaco.editor.setTheme(dark ? 'vs-dark' : 'vs')
}

function isDark(color: string): boolean {
  const [red, green, blue] = (color.match(/[\d.]+/g) ?? []).map(Number)
  return red !== undefined && green !== undefined && blue !== undefined && 0.3 * red + 0.6 * green + 0.1 * blue < 128
}

interface PageComponent {
  context?: { pageContext?: { getService(name: string): { getContributionsAsync(ids: string[]): Promise<unknown> } } }
}

/** The page loads its editor with the first diff it opens. The list of all changed files has none, so this asks for it. */
function loadMonaco() {
  const tree = document.querySelector(TREE)
  if (!tree) return
  for (const { stateNode } of fibers(tree, 200)) {
    const page = (stateNode as PageComponent | null)?.context?.pageContext
    if (page) return void page.getService('IVssContributionService').getContributionsAsync(['ms.vss-features.monaco-editor']).catch(() => {})
  }
}

const MONACO_CHECK_MS = 100

function showPlainText(target: HTMLElement, path: string, text: string): () => void {
  loadMonaco()
  const plain = document.createElement('pre')
  plain.textContent = text
  target.replaceChildren(plain)
  const waiting = setInterval(() => pageMonaco() && showFile(target, { path, text }), MONACO_CHECK_MS)
  return () => {
    clearInterval(waiting)
    plain.remove()
  }
}
