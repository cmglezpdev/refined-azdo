import { useCallback, useEffect, useMemo, useState } from 'react'
import type { PrRoute } from '@/app/App'
import { Slot, useAnchors } from '@/app/dom'
import { prUrl } from '@/app/route'
import { saveSettings, type Settings } from '@/app/settings'
import { useDiff, useOwnership, usePullRequest, useRepoFiles, type Ownership } from '@/azdo/queries'
import { MARK } from '@/constants'
import { matchesAny } from '@/domain/globs'
import { FileViewer } from './FileViewer'
import { openDiff, useNativeFiles, useNativePick, useTreeRules, type FileTag } from './nativeTree'
import { RepoTree } from './RepoTree'
import { HideToggle, ModeSwitch, type TreeMode } from './Toolbar'
import './pr-files.css'

const MODE_KEY = 'azx-tree-mode'
const readMode = (): TreeMode => (sessionStorage.getItem(MODE_KEY) === 'repository' ? 'repository' : 'changes')

export function PrFiles({ route, settings }: { route: PrRoute; settings: Settings }) {
  const { repoRef, prId, filePath } = route
  const { repositoryTree, hideTestsButton, otherPrChanges, onlyMyChangesButton, materialIcons, colorNewFiles } = settings
  // With its button off, nothing on the page could bring the hidden files back.
  const hideTests = hideTestsButton && settings.hideTests
  const hideOtherPrFiles = onlyMyChangesButton && settings.hideOtherPrFiles
  const needsOwnership = otherPrChanges || onlyMyChangesButton
  const { data: pr } = usePullRequest(repoRef, prId, repositoryTree || needsOwnership)
  const ownership = useOwnership(needsOwnership ? pr : undefined)
  const { data: diff } = useDiff(repoRef, pr?.targetCommit, repositoryTree ? pr?.sourceCommit : undefined)
  const nativeFiles = useNativeFiles()

  const [chosenMode, setMode] = useState(readMode)
  const mode = repositoryTree ? chosenMode : 'changes'
  const [switched, setSwitched] = useState(false)
  const [opened, setOpened] = useState<string | null>(null)
  const viewing = repositoryTree ? opened : null
  const repoFiles = useRepoFiles(repoRef, pr?.sourceCommit, mode === 'repository')

  const [filterButton] = useAnchors('.repos-compare-toolbar .repos-compare-filter')
  const [treePane] = useAnchors('.repos-changes-explorer-splitter > .vss-Splitter--pane-fixed')
  const [diffPane] = useAnchors('.repos-changes-explorer-splitter > .vss-Splitter--pane-flexible')

  const isTest = useMemo(() => matchesAny(settings.testGlobs), [settings.testGlobs])
  const isTheirs = useCallback((path: string) => ownership?.files.get(path)?.kind === 'theirs', [ownership])
  const isHidden = useCallback(
    (path: string) => (hideTests && isTest(path)) || (hideOtherPrFiles && isTheirs(path)),
    [hideTests, hideOtherPrFiles, isTest, isTheirs],
  )
  const tagOf = useCallback((path: string) => (otherPrChanges ? fileTag(ownership, path) : null), [otherPrChanges, ownership])
  useTreeRules(nativeFiles, { isHidden, tagOf })

  useEffect(() => {
    if (!colorNewFiles) return
    document.documentElement.setAttribute(MARK.colorNewFiles, '')
    return () => document.documentElement.removeAttribute(MARK.colorNewFiles)
  }, [colorNewFiles])

  const closeViewer = useCallback(() => setOpened(null), [])
  useEffect(closeViewer, [filePath, closeViewer])
  useNativePick(treePane, closeViewer)

  const changed = useMemo(() => new Set([...nativeFiles, ...(diff?.files.keys() ?? [])]), [nativeFiles, diff])
  const allFiles = repoFiles.data
  const listed = useMemo(() => (hideTests ? allFiles?.filter((path) => !isTest(path)) : allFiles), [allFiles, hideTests, isTest])
  const hiddenTests = mode === 'repository' && allFiles && listed ? allFiles.length - listed.length : nativeFiles.filter(isTest).length

  const changeMode = (next: TreeMode) => {
    sessionStorage.setItem(MODE_KEY, next)
    setSwitched(true)
    setMode(next)
  }

  const openFile = (path: string) => {
    if (!changed.has(path)) return setOpened(path)
    closeViewer()
    void openDiff(path, `${prUrl(repoRef, prId)}?_a=files&path=${encodeURIComponent(path)}`)
  }

  const hasOtherPrs = onlyMyChangesButton && ownership !== undefined && ownership.dependencies.length > 0

  return (
    <>
      {filterButton && (repositoryTree || hideTestsButton || hasOtherPrs) && (
        <Slot anchor={filterButton} place="after" className="azx-files-toolbar">
          {repositoryTree && <ModeSwitch mode={mode} onChange={changeMode} />}
          {hideTestsButton && (
            <HideToggle
              icon="TestBeaker"
              label="Hide tests"
              what="tests"
              title="Hide the files that match the test patterns in the settings"
              on={hideTests}
              hidden={hiddenTests}
              onChange={(on) => void saveSettings({ hideTests: on })}
            />
          )}
          {hasOtherPrs && (
            <HideToggle
              icon="Contact"
              label="Only my changes"
              what="from other PRs"
              title="Hide the files that come from other pull requests merged into this one"
              on={hideOtherPrFiles}
              hidden={nativeFiles.filter(isTheirs).length}
              onChange={(on) => void saveSettings({ hideOtherPrFiles: on })}
            />
          )}
        </Slot>
      )}
      {mode === 'repository' && treePane && (
        <Slot anchor={treePane} place="append" className="azx-repo-pane">
          {listed ? (
            <RepoTree
              files={listed}
              changed={changed}
              current={viewing ?? filePath}
              autoFocus={switched}
              materialIcons={materialIcons}
              onOpen={openFile}
              onEscape={() => (viewing ? closeViewer() : changeMode('changes'))}
            />
          ) : (
            <div className="azx-repo-note" role="status">
              {repoFiles.error ? `The files did not load. ${repoFiles.error.message}` : 'Loading files…'}
            </div>
          )}
        </Slot>
      )}
      {viewing && pr && diffPane && (
        <FileViewer
          key={viewing}
          pane={diffPane}
          repoRef={repoRef}
          commit={pr.sourceCommit}
          path={viewing}
          materialIcons={materialIcons}
          onClose={closeViewer}
        />
      )}
    </>
  )
}

function fileTag(ownership: Ownership | undefined, path: string): FileTag | null {
  const owner = ownership?.files.get(path)
  if (!owner || owner.kind === 'mine') return null
  const prs = owner.prIds.map((id) => `!${id}`).join(' ')
  return { kind: owner.kind, text: owner.kind === 'theirs' ? prs : `also ${prs}` }
}
