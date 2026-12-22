import { useEffect } from 'react'
import { onDomChange } from '@/app/dom'
import { ATTR, DIFF_CARD, FILE_ROW } from '@/bridge/protocol'
import { MARK } from '@/constants'
import { fileIcon } from '@/domain/fileIcon'
import { iconImages } from './FileIcon'
import './file-icons.css'

const STOCK_ICON = `:is(${FILE_ROW}) .icon-margin.fabric-icon, ${DIFF_CARD} .repos-change-summary-file-icon`

/** React owns the icon nodes of Azure DevOps, so this only sets attributes and styles. */
export function StockIcons() {
  useEffect(() => {
    const apply = () => {
      const background = pageBackground()
      if (document.documentElement.getAttribute(MARK.background) !== background) document.documentElement.setAttribute(MARK.background, background)
      for (const icon of document.querySelectorAll<HTMLElement>(STOCK_ICON)) setIcon(icon, iconFor(icon))
    }
    apply()
    const stop = onDomChange(apply)
    return () => {
      stop()
      document.documentElement.removeAttribute(MARK.background)
      for (const icon of document.querySelectorAll<HTMLElement>(STOCK_ICON)) setIcon(icon, null)
    }
  }, [])
  return null
}

function iconFor(icon: Element): string | null {
  const item = icon.closest(`[${ATTR.path}]`)
  if (!item) return null
  const path = item.getAttribute(ATTR.path)!
  if (item.getAttribute(ATTR.isFolder) !== 'true' && !item.hasAttribute(ATTR.isSubmodule)) return fileIcon(path, 'file')
  return fileIcon(path, item.getAttribute('aria-expanded') === 'true' ? 'open-folder' : 'folder')
}

function setIcon(element: HTMLElement, icon: string | null) {
  if (element.getAttribute(MARK.icon) === icon) return
  if (icon === null) {
    element.removeAttribute(MARK.icon)
    for (const property of Object.keys(iconImages(''))) element.style.removeProperty(property)
  } else {
    element.setAttribute(MARK.icon, icon)
    for (const [property, value] of Object.entries(iconImages(icon))) element.style.setProperty(property, value)
  }
}

function pageBackground(): 'light' | 'dark' {
  const color = getComputedStyle(document.body).getPropertyValue('--background-color')
  const [red = 255, green = 255, blue = 255] = (color.match(/[\d.]+/g) ?? []).map(Number)
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue < 128 ? 'dark' : 'light'
}
