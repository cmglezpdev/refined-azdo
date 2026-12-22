import type { CSSProperties } from 'react'
import { browser } from 'wxt/browser'
import { MARK } from '@/constants'
import { fileIcon, lightIcon, type FileKind } from '@/domain/fileIcon'
import { Icon } from '@/features/pr-files/Icon'

const image = (icon: string) => `url("${browser.runtime.getURL(`/file-icons/${icon}.svg`)}")`

/** CSS draws the icon on the element that has `MARK.icon` and these properties. */
export const iconImages = (icon: string) => ({ '--azx-icon': image(icon), '--azx-icon-light': image(lightIcon(icon)) })

export function FileIcon({ path, kind, material }: { path: string; kind: FileKind; material: boolean }) {
  if (!material) {
    return kind === 'file' ? <Icon name="Page" className="medium" /> : <Icon name="FabricFolderFill" className="medium repos-folder-icon" />
  }
  const icon = fileIcon(path, kind)
  return <span aria-hidden="true" {...{ [MARK.icon]: icon }} style={iconImages(icon) as CSSProperties} />
}
