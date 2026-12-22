import { useQuery } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { Slot, useAnchors } from '@/app/dom'
import { prUrl } from '@/app/route'
import type { Settings } from '@/app/settings'
import { AzdoError, getConflicts, getFailedChecks } from '@/azdo/client'
import { useMe, useThreads } from '@/azdo/queries'
import { branchName, type PullRequest } from '@/domain/model'
import {
  describeConflicts,
  describeFailures,
  describeThreads,
  fillTemplate,
  pullRequestValues,
  threadsToResolve,
  type PromptKind,
  type PromptPreset,
} from '@/domain/prompts'
import { CopiedTip, useCopy } from './buttons'
import { Popover } from './Floating'
import { Menu } from './Menu'
import { threadUrl } from './threadUrl'

type WholePrKind = Exclude<PromptKind, 'one-comment'>
type WholePrPreset = PromptPreset & { kind: WholePrKind }

const isForWholePr = (preset: PromptPreset): preset is WholePrPreset => preset.kind !== 'one-comment'

/** "Copy prompt" in the header: prompts about the failing build, all open comments, the merge conflicts and a review. */
export function PromptMenu({ pr, settings }: { pr: PullRequest; settings: Settings }) {
  const [titleRow] = useAnchors('.repos-pr-header .repos-pr-title-row')
  const ref = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const { copied, copy } = useCopy()
  const presets = settings.prompts.filter(isForWholePr)
  if (!titleRow || presets.length === 0) return null
  return (
    <Slot anchor={titleRow} place="after" className="azx-prompt-menu">
      <div ref={ref} className="bolt-expandable-button">
        <button
          type="button"
          aria-haspopup="true"
          aria-expanded={open}
          className="bolt-button enabled bolt-focus-treatment"
          onClick={() => setOpen(!open)}
        >
          Copy prompt
          <span className="fluent-icons-enabled">
            <span aria-hidden="true" className="icon-right font-weight-normal flex-noshrink fabric-icon ms-Icon--ChevronDownMed small" />
          </span>
        </button>
      </div>
      {open && (
        <Popover anchor={ref.current!} align="end" label="Copy prompt" className="azx-menu-popover" onClose={() => setOpen(false)}>
          <Entries
            pr={pr}
            bots={settings.reviewBots}
            presets={presets}
            onPick={(prompt) => {
              copy(prompt)
              setOpen(false)
              ref.current?.querySelector('button')?.focus()
            }}
          />
        </Popover>
      )}
      {copied && <CopiedTip anchor={ref.current!} text="Prompt copied!" />}
    </Slot>
  )
}

interface EntriesProps {
  pr: PullRequest
  bots: string[]
  presets: WholePrPreset[]
  onPick: (prompt: string) => void
}

/** The values that only this kind of prompt has, or why there are none. */
type Subject = { values: Record<string, string> } | { missing: string }

function Entries({ pr, bots, presets, onPick }: EntriesProps) {
  const needs = (kind: WholePrKind) => presets.some((preset) => preset.kind === kind)
  const me = useMe(pr.repoRef.orgUrl)
  const threads = useThreads(pr.repoRef, pr.id)
  const failures = useQuery({
    queryKey: ['failed-checks', pr.repoRef, pr.id],
    queryFn: () => getFailedChecks(pr),
    enabled: needs('failing-build'),
  })
  const conflicts = useQuery({
    queryKey: ['conflicts', pr.repoRef, pr.id],
    queryFn: () => getConflicts(pr),
    enabled: needs('conflicts'),
  })

  const failingBuild = (): Subject => {
    if (failures.error) return { missing: failures.error instanceof AzdoError && failures.error.status === 401 ? 'Sign in to see the builds' : failures.error.message }
    if (!failures.data) return { missing: 'Checking the builds…' }
    return failures.data.length > 0 ? { values: { failures: describeFailures(failures.data) } } : { missing: 'No failing build' }
  }
  const allComments = (): Subject => {
    if (threads.error) return { missing: threads.error.message }
    if (!threads.data || me.isPending) return { missing: 'Reading the comments…' }
    const open = threadsToResolve(threads.data, me.data?.id ?? null, bots)
    return open.length > 0 ? { values: { comments: describeThreads(open, (thread) => threadUrl(pr, thread)) } } : { missing: 'No active comments' }
  }
  const mergeConflicts = (): Subject => {
    if (conflicts.error) return { missing: conflicts.error.message }
    if (!conflicts.data) return { missing: 'Checking for conflicts…' }
    return conflicts.data.length > 0
      ? { values: { conflicts: describeConflicts(conflicts.data, branchName(pr.sourceRef), branchName(pr.targetRef)) } }
      : { missing: 'No conflicts' }
  }
  const subjects: Record<WholePrKind, Subject> = {
    'failing-build': failingBuild(),
    'all-comments': allComments(),
    conflicts: mergeConflicts(),
    review: { values: {} },
  }

  return (
    <Menu
      label="Copy prompt"
      entries={presets.map((preset) => {
        const subject = subjects[preset.kind]
        return {
          id: preset.id,
          label: preset.label,
          disabled: 'missing' in subject ? subject.missing : undefined,
          run: () => 'values' in subject && onPick(fillTemplate(preset.template, { ...pullRequestValues(pr, prUrl(pr.repoRef, pr.id)), ...subject.values })),
        }
      })}
    />
  )
}
