import { FIX_LABEL, REVIEWED_BY } from './bots'
import { branchName, type Conflict, type PullRequest, type Thread } from './model'
import { isOpen, isReviewBotSummary } from './threads'

export type PromptKind = 'failing-build' | 'all-comments' | 'conflicts' | 'review' | 'one-comment'

/** `template` holds `{{name}}` placeholders. `PROMPT_VARIABLES` lists the ones each kind can use. */
export interface PromptPreset {
  id: string
  label: string
  kind: PromptKind
  template: string
}

export const PROMPT_VARIABLES: Record<PromptKind, string[]> = {
  'failing-build': ['prId', 'prUrl', 'title', 'sourceBranch', 'targetBranch', 'failures'],
  'all-comments': ['prId', 'prUrl', 'title', 'sourceBranch', 'targetBranch', 'comments'],
  conflicts: ['prId', 'prUrl', 'title', 'sourceBranch', 'targetBranch', 'conflicts'],
  review: ['prId', 'prUrl', 'title', 'sourceBranch', 'targetBranch'],
  'one-comment': ['prId', 'prUrl', 'title', 'sourceBranch', 'targetBranch', 'comment'],
}

export const DEFAULT_PROMPTS: PromptPreset[] = [
  {
    id: 'fix-build',
    label: 'Fix the failing build',
    kind: 'failing-build',
    template: `The build for this pull request is failing. Find the root cause and fix it on the source branch.

Pull request: {{title}}
{{prUrl}}
Branch: {{sourceBranch}} into {{targetBranch}}

Failures:
{{failures}}

Reproduce the failure locally first. Fix the cause, do not silence the check. Then run the same build or tests again and show that they pass.`,
  },
  {
    id: 'resolve-comments',
    label: 'Resolve the active comments',
    kind: 'all-comments',
    template: `Resolve the active review comments on this pull request.

Pull request: {{title}}
{{prUrl}}
Branch: {{sourceBranch}} into {{targetBranch}}

Comments:
{{comments}}

Judge each comment on its merits against the current code. If it is right, fix it. If it is wrong, say why and leave the code alone. Finish with one line per comment: what you changed, or why you did not.`,
  },
  {
    id: 'resolve-conflicts',
    label: 'Resolve the merge conflicts',
    kind: 'conflicts',
    template: `This pull request has merge conflicts. Resolve them on the source branch.

Pull request: {{title}}
{{prUrl}}
Branch: {{sourceBranch}} into {{targetBranch}}

Conflicts:
{{conflicts}}

Merge the latest {{targetBranch}} into {{sourceBranch}}. For each file, read the commits of both branches that touched it, so you know what each side wanted. Write a result that keeps the intent of both. Do not just pick one side. Leave no conflict markers. Then run the build and the tests and show that they pass. Finish with one line per file: what each side wanted, and how you kept it.`,
  },
  {
    id: 'review-pr',
    label: 'Review this pull request',
    kind: 'review',
    template: `Review pull request {{prId}}: {{title}}
{{prUrl}}
Branch: {{sourceBranch}} into {{targetBranch}}

1. Learn what was asked. Before you read any code, read in Azure DevOps:
- The user story linked to the pull request, with its acceptance criteria.
- The tasks linked to it.
- The description the author wrote.
- Every comment thread, open and resolved. Note which ones the code does not answer.

2. Read the diff of {{sourceBranch}} against {{targetBranch}}, and the code around it that you need to understand it. Check that it does what the user story and the tasks ask, and that it works.

3. Report the problems. Each one needs proof: the input or steps that make it fail, or the acceptance criterion it misses.

Group the problems by severity, most severe first:
- Critical: misses what the user story asks, loses or corrupts data, or opens a security hole.
- Bug: wrong behavior in a case that can happen.
- Minor: a real problem with a small effect.

Write each one as:
**file:line** What is wrong, in one line.
Why: the proof.
Fix: how to fix it.

If you suspect a problem but cannot prove it, for example because you cannot run the code, do not drop it. List it under "Possible problems" in the same form, with what makes you suspect it in Why, and what would confirm it.

Then list the comments the code does not answer yet. End with one line: does the pull request do what the user story asks? If you found no problems, say so. Do not invent any.`,
  },
  {
    id: 'resolve-comment',
    label: 'Resolve this comment',
    kind: 'one-comment',
    template: `Resolve this review comment.

Pull request: {{title}}
{{prUrl}}
Branch: {{sourceBranch}} into {{targetBranch}}

{{comment}}

Check the comment against the current code first. If it is right, fix it with the smallest change. If it is wrong, explain why and change nothing.`,
  },
]

export const fillTemplate = (template: string, values: Record<string, string>) =>
  template.replace(/\{\{(\w+)\}\}/g, (placeholder, name: string) => values[name] ?? placeholder)

export const pullRequestValues = (pr: PullRequest, prUrl: string) => ({
  prId: String(pr.id),
  prUrl,
  title: pr.title,
  sourceBranch: branchName(pr.sourceRef),
  targetBranch: branchName(pr.targetRef),
})

/** Open threads someone else started, without the "I reviewed this" comments of bots. */
export const threadsToResolve = (threads: Thread[], meId: string | null, bots: string[]) =>
  threads.filter((thread) => isOpen(thread) && thread.comments[0].author.id !== meId && !isReviewBotSummary(thread, bots))

const CODE = '```[\\s\\S]*?```|`[^`\\n]+`'
const HTML_COMMENT = '<!--[\\s\\S]*?-->'
const FIX_LINK = [
  `\\[!\\[${FIX_LABEL}\\]\\([^)]*\\)\\]\\([^)]*\\)`,
  `\\[\\W*${FIX_LABEL}\\]\\([^)]*\\)`,
  `<a\\b[^>]*>(?:(?!</a>)[\\s\\S])*?${FIX_LABEL}(?:(?!</a>)[\\s\\S])*</a>`,
].join('|')
const NOISE = new RegExp(`(${CODE})|${HTML_COMMENT}|${FIX_LINK}|${REVIEWED_BY}`, 'gim')
const EMPTY_LINE = new RegExp(`(${CODE})|^(?:\\s|&nbsp;|[·・•|]|</?(?:p|sup|sub|div)>)+$`, 'gm')

const keepCode = (_match: string, code?: string) => code ?? ''

/** The comment without what only its page needs: HTML comments and the links a bot adds at the end. */
export const cleanComment = (text: string) =>
  text
    .replace(NOISE, keepCode)
    .replace(EMPTY_LINE, keepCode)
    .replace(/\n{3,}/g, '\n\n')
    .trim()

export function describeThread(thread: Thread, url: string): string {
  const [first, ...replies] = thread.comments
  const line = thread.file?.line ? `, line ${thread.file.line}` : ''
  return [
    [...(thread.file ? [`File: ${thread.file.path}${line}`] : []), `Author: ${first.author.name}`, `Link: ${url}`].join('\n'),
    cleanComment(first.text),
    ...replies.map((reply) => `Reply from ${reply.author.name}:\n${cleanComment(reply.text)}`),
  ].join('\n\n')
}

export const describeThreads = (threads: Thread[], urlOf: (thread: Thread) => string) =>
  threads.map((thread, index) => `### Comment ${index + 1}\n${describeThread(thread, urlOf(thread))}`).join('\n\n')

/** `source` and `target` are the branch names. */
export const describeConflicts = (conflicts: Conflict[], source: string, target: string) =>
  conflicts
    .map(({ path, changes }) => `- ${path}: ${changes ? `${changes.source} on ${source}, ${changes.target} on ${target}` : `in conflict between ${source} and ${target}`}`)
    .join('\n')

export const describeFailures = (failures: { name: string; url: string; details: string[] }[]) =>
  failures
    .map(({ name, url, details }) =>
      [`### ${name}`, url, '', ...(details.length > 0 ? ['```', ...details, '```'] : ['The build gave no error message.'])].join('\n'),
    )
    .join('\n\n')
