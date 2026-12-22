import { useEffect, useMemo } from 'react'
import { onDomChange, useDomValue } from '@/app/dom'
import { skipHiddenRows } from '@/app/hiddenRows'
import { ATTR, DIFF_CARD, send, TREE, TREE_ROW } from '@/bridge/protocol'
import { MARK } from '@/constants'
import { foldersAbove } from '@/domain/fileTree'

export interface FileTag {
  text: string
  kind: 'theirs' | 'mixed'
}

export interface TreeRules {
  isHidden: (path: string) => boolean
  tagOf: (path: string) => FileTag | null
}

const readFiles = () => document.querySelector(TREE)?.getAttribute(ATTR.files) ?? '[]'

/** The files in the native tree now. The native filter and the update picker change them. */
export function useNativeFiles(): string[] {
  const json = useDomValue(readFiles)
  return useMemo(() => JSON.parse(json) as string[], [json])
}

/** Hides and tags rows of the native tree and file cards. React owns those nodes, so this only sets attributes. */
export function useTreeRules(files: string[], { isHidden, tagOf }: TreeRules) {
  useEffect(() => {
    const visible = files.filter((path) => !isHidden(path))
    const visibleFolders = new Set(visible.flatMap(foldersAbove))
    const hidesSome = visible.length < files.length
    const drawn = new WeakSet<Element>()
    const apply = () => {
      const tree = document.querySelector(TREE)
      if (hidesSome && tree && !drawn.has(tree)) {
        drawn.add(tree)
        send(tree, 'azx:draw-all-rows', null)
      }
      for (const row of document.querySelectorAll(TREE_ROW)) {
        const path = row.getAttribute(ATTR.path)
        if (path === null) continue
        const isFolder = row.getAttribute(ATTR.isFolder) === 'true'
        row.toggleAttribute(MARK.hidden, isFolder ? hidesSome && !visibleFolders.has(path) : isHidden(path))
        setTag(row, isFolder || row.getAttribute(ATTR.isComment) === 'true' ? null : tagOf(path))
      }
      for (const card of document.querySelectorAll(DIFF_CARD)) {
        const path = card.getAttribute(ATTR.path)
        card.toggleAttribute(MARK.hidden, path !== null && isHidden(path))
      }
    }
    apply()
    const stop = onDomChange(apply)
    const stopSkipping = skipHiddenRows(TREE)
    return () => {
      stop()
      stopSkipping()
      document.querySelectorAll(`[${MARK.hidden}]`).forEach((element) => element.removeAttribute(MARK.hidden))
      document.querySelectorAll(TREE_ROW).forEach((row) => setTag(row, null))
    }
  }, [files, isHidden, tagOf])
}

/** CSS draws the tag from these attributes, right after the file name. */
function setTag(row: Element, tag: FileTag | null) {
  const label = row.querySelector('.bolt-tree-cell .text-ellipsis')?.parentElement
  if (!label || (label.getAttribute(MARK.tag) === (tag?.text ?? null) && label.getAttribute(MARK.tagKind) === (tag?.kind ?? null))) return
  if (tag) {
    label.setAttribute(MARK.tag, tag.text)
    label.setAttribute(MARK.tagKind, tag.kind)
  } else {
    label.removeAttribute(MARK.tag)
    label.removeAttribute(MARK.tagKind)
  }
}

const ROW_CONTROLS = '[role=checkbox], button, .bolt-tree-expand-button'

/** Calls back when the user picks a file or folder in the native tree, even the one already selected. */
export function useNativePick(pane: Element | undefined, onPick: () => void) {
  useEffect(() => {
    if (!pane) return
    const pick = (event: Event) => {
      const target = event.target as Element
      if (event instanceof KeyboardEvent && event.key !== 'Enter') return
      if (target.closest(ROW_CONTROLS)) return
      if (target.closest(`${TREE_ROW}, .repos-changes-explorer-tree-root-content`)) onPick()
    }
    pane.addEventListener('click', pick)
    pane.addEventListener('keydown', pick)
    return () => {
      pane.removeEventListener('click', pick)
      pane.removeEventListener('keydown', pick)
    }
  }, [pane, onPick])
}

const DRAW_FRAMES = 20

/** Opens the native diff of a changed file. A click on its row keeps the page. The URL reloads it, so it comes last. */
export async function openDiff(path: string, url: string) {
  if (clickRow(path)) return
  const tree = document.querySelector(TREE)
  if (tree) {
    send(tree, 'azx:draw-all-rows', null)
    for (let frame = 0; frame < DRAW_FRAMES; frame++) {
      await new Promise(requestAnimationFrame)
      if (clickRow(path)) return
    }
  }
  location.assign(url)
}

function clickRow(path: string): boolean {
  const row = document.querySelector<HTMLElement>(`${TREE_ROW}[${ATTR.path}="${CSS.escape(path)}"][${ATTR.isFolder}=false]`)
  row?.click()
  return row !== null
}
