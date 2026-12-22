import { useEffect, useMemo, useState } from 'react'
import { usePrefetchBlame, usePullRequest, type FileVersion } from '@/azdo/queries'
import type { PrRoute } from '@/app/App'
import { useDomValue } from '@/app/dom'
import type { Settings } from '@/app/settings'
import { CODE_EDITOR, FILE_VIEW } from '@/bridge/protocol'
import type { PullRequest } from '@/domain/model'
import { LineBlame, LoadingLine } from './LineBlame'
import { isSameLine, lineAt, versionOn, type LineRef } from './lines'
import { OtherPrLines } from './OtherPrLines'
import './blame.css'

export function Blame({ route, settings }: { route: PrRoute; settings: Settings }) {
  const { data: pr } = usePullRequest(route.repoRef, route.prId, settings.blame || settings.otherPrChanges)
  return (
    <>
      {settings.blame && <ClickedLine pr={pr} />}
      {settings.blame && <PrefetchFilesOnScreen pr={pr} />}
      {settings.otherPrChanges && pr && <OtherPrLines pr={pr} />}
    </>
  )
}

/** Both sides of each editor. Not the list of all changed files, which can show hundreds. */
function PrefetchFilesOnScreen({ pr }: { pr: PullRequest | undefined }) {
  const shown = useDomValue(() => {
    const containers = [...document.querySelectorAll(`${CODE_EDITOR}, ${FILE_VIEW}`)]
    const versions = containers.flatMap((container) => [versionOn(container, 'right'), versionOn(container, 'left')])
    return JSON.stringify(versions.filter((version) => version !== null))
  })
  usePrefetchBlame(pr, useMemo(() => JSON.parse(shown) as FileVersion[], [shown]))
  return null
}

/** A press that moves further than this selects text. */
const DRAG_PX = 4

function ClickedLine({ pr }: { pr: PullRequest | undefined }) {
  const [line, setLine] = useState<LineRef | null>(null)
  useEffect(() => {
    let pressed = { x: 0, y: 0 }
    const onPress = (event: MouseEvent) => {
      pressed = { x: event.clientX, y: event.clientY }
    }
    // Listens before the page and only reads, so selection and comments work as before.
    const onClick = (event: MouseEvent) => {
      if (event.detail !== 1 || event.shiftKey || event.metaKey || event.ctrlKey || (event.target as Element).closest('.azx')) return
      if (Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > DRAG_PX) return
      const clicked = lineAt(event)
      if (clicked) setLine((current) => (current && isSameLine(current, clicked) ? null : clicked))
    }
    document.addEventListener('mousedown', onPress, true)
    document.addEventListener('click', onClick, true)
    return () => {
      document.removeEventListener('mousedown', onPress, true)
      document.removeEventListener('click', onClick, true)
    }
  }, [])
  return line && (pr ? <LineBlame pr={pr} line={line} /> : <LoadingLine line={line} />)
}
