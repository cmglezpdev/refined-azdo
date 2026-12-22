import { ATTR, CODE_EDITOR, DELETED_BLOCK, DIFF_CARD, FILE_VIEW } from '@/bridge/protocol'
import type { FileVersion } from '@/azdo/queries'

export type Side = 'left' | 'right'

export interface LineRef {
  /** The editor, file view or card that says which version of the file is on screen. */
  container: HTMLElement
  version: FileVersion
  side: Side
  line: number
  /** A Monaco editor draws only the visible lines and reuses their elements. A row of the stacked view stays. */
  place: { kind: 'monaco'; editor: HTMLElement } | { kind: 'row'; content: HTMLElement }
}

export const isSameVersion = (a: FileVersion, b: FileVersion | null) => a.path === b?.path && a.commit === b.commit

export const isSameLine = (a: LineRef, b: LineRef) =>
  a.container === b.container && a.side === b.side && a.line === b.line && isSameVersion(a.version, b.version)

export function versionOn(container: Element, side: Side): FileVersion | null {
  const path = container.getAttribute(side === 'right' ? ATTR.path : ATTR.originalPath)
  const commit = container.getAttribute(side === 'right' ? ATTR.commit : ATTR.originalCommit)
  return path && commit ? { path, commit } : null
}

/** The line of code under a click. Null for anything else, such as a comment, the gutter or an empty area. */
export function lineAt(event: MouseEvent): LineRef | null {
  const target = event.target as Element
  const found = rowAt(target) ?? monacoLineAt(target.matches('.lines-content > .view-lines') ? (deletedLineAt(event) ?? target) : target)
  const version = found && versionOn(found.container, found.side)
  return version ? { ...found, version } : null
}

function rowAt(target: Element): Omit<LineRef, 'version'> | null {
  const content = target.closest<HTMLElement>('.repos-line-content')
  const container = content?.closest<HTMLElement>(DIFF_CARD)
  if (!content || !container) return null
  // Azure DevOps counts an empty line after the final line break. Git does not.
  if (content.querySelector('.empty-line') && !content.parentElement?.nextElementSibling) return null
  const { mline, oline } = content.dataset
  const line = Number(mline ?? oline)
  return line ? { container, side: mline ? 'right' : 'left', line, place: { kind: 'row', content } } : null
}

/** The layer with the code lies over the deleted lines of an inline diff and takes their clicks. */
const deletedLineAt = ({ clientX, clientY }: MouseEvent) =>
  document.elementsFromPoint(clientX, clientY).find((element) => element.matches(`${DELETED_BLOCK} > .view-line`))

function monacoLineAt(target: Element): Omit<LineRef, 'version'> | null {
  const element = target.closest<HTMLElement>('.view-line')
  const editor = element?.closest<HTMLElement>('.monaco-editor')
  const container = editor?.closest<HTMLElement>(`${CODE_EDITOR}, ${FILE_VIEW}`)
  if (!element || !editor || !container) return null
  const place = { kind: 'monaco', editor } as const
  const block = element.closest(DELETED_BLOCK)
  if (block) {
    const first = Number(block.getAttribute(ATTR.originalLine))
    return first ? { container, side: 'left', line: first + [...block.children].indexOf(element), place } : null
  }
  if (!element.parentElement?.matches('.lines-content > .view-lines')) return null
  const number = numberedLines(editor).findLast(({ top }) => top <= element.offsetTop)
  if (!number || isEndOfFile(editor, element, number.line)) return null
  return { container, side: editor.closest('.editor.original') ? 'left' : 'right', line: number.line, place }
}

/** Monaco shows an empty last line after the final line break. Git has no such line. */
const isEndOfFile = (editor: Element, element: Element, line: number) =>
  element.textContent === '' && numberedLines(editor).every((other) => other.line <= line)

function numberedLines(editor: Element) {
  return [...editor.querySelectorAll<HTMLElement>('.margin-view-overlays > div')]
    .map((row) => ({ top: row.offsetTop, line: Number(row.querySelector('.line-numbers')?.textContent) }))
    .filter(({ line }) => line > 0)
    .sort((a, b) => a.top - b.top)
}

export interface LineBox {
  top: number
  height: number
  /** Where the code ends on screen, before the room kept for the note. */
  end: number
}

/** Where a line is now. 'offscreen' when Monaco has not drawn it, null when the editor has no such line. */
export function boxOf(editor: HTMLElement, { side, line }: LineRef): LineBox | 'offscreen' | null {
  if (side === 'left' && !editor.closest('.editor.original')) {
    for (const block of editor.querySelectorAll<HTMLElement>(`.view-zones > [${ATTR.originalLine}]`)) {
      const element = block.children[line - Number(block.getAttribute(ATTR.originalLine))] as HTMLElement | undefined
      if (element) return block.offsetParent ? toBox(element, block.offsetTop) : 'offscreen'
    }
    return null
  }
  const top = numberedLines(editor).find((numbered) => numbered.line === line)?.top
  const element = [...editor.querySelectorAll<HTMLElement>('.lines-content > .view-lines > .view-line')].find((candidate) => candidate.offsetTop === top)
  return element ? toBox(element, 0) : 'offscreen'
}

function toBox(element: HTMLElement, parentTop: number): LineBox {
  const code = element.firstElementChild ?? element
  const room = code.querySelector('.azx-line-end')
  return {
    top: parentTop + element.offsetTop,
    height: element.offsetHeight,
    end: room ? room.getBoundingClientRect().left : code.getBoundingClientRect().right,
  }
}
