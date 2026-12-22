import { expect, test } from 'vitest'
import type { Conflict, Person, PullRequest, Thread } from './model'
import { cleanComment, describeConflicts, describeFailures, describeThread, describeThreads, fillTemplate, pullRequestValues, threadsToResolve } from './prompts'

const person = (name: string): Person => ({ id: name, name, avatarUrl: null })

const thread = (id: number, author: string, text: string, over: Partial<Thread> = {}): Thread => ({
  id,
  status: 'active',
  file: null,
  comments: [{ id: 1, author: person(author), text, date: '2026-12-11T10:00:00Z' }],
  ...over,
})

const FINDING = `### Filter drops the last row

**High Severity**

<!-- DESCRIPTION START -->
The loop ends at \`length - 1\`.
<!-- DESCRIPTION END -->

<!-- LOCATIONS START
src/a.ts#L1-L2
LOCATIONS END -->

<p><a href="https://cursor.com/open?x=1"><picture><img alt="Fix in Cursor" src="https://cursor.com/a.png"></picture></a>&nbsp;<a href="https://cursor.com/agents?x=1"><img alt="Fix in Web" src="b.png"></a></p>

<sup>Reviewed by [Cursor Bugbot](https://cursor.com/bugbot) for commit abc123. Configure [here](https://cursor.com/dashboard).</sup>`

test('keeps what a bot found and drops its hidden notes and links', () => {
  expect(cleanComment(FINDING)).toBe('### Filter drops the last row\n\n**High Severity**\n\nThe loop ends at `length - 1`.')
})

test.each([
  ['[Fix in Cursor](https://cursor.com/open?x=1)・[Fix in Web](https://cursor.com/agents)', ''],
  ['Broken.\n\n[![Fix in Cursor](https://cursor.com/a.png)](https://cursor.com/open?x=1)', 'Broken.'],
  ['See [the docs](https://example.com) first', 'See [the docs](https://example.com) first'],
  ['Render `<!-- slot -->` here', 'Render `<!-- slot -->` here'],
  ['Use this:\n```html\n<!-- keep -->\n<div>\n```', 'Use this:\n```html\n<!-- keep -->\n<div>\n```'],
])('cleans %j', (text, expected) => {
  expect(cleanComment(text)).toBe(expected)
})

test('describes a thread with its place, author, link and replies', () => {
  const replied = thread(7, 'Ana', 'Rename this', {
    file: { path: '/src/a.ts', line: 58 },
    comments: [
      { id: 1, author: person('Ana'), text: 'Rename this', date: '' },
      { id: 2, author: person('Luis'), text: 'To what?<!-- x -->', date: '' },
    ],
  })
  expect(describeThread(replied, 'https://pr?discussionId=7')).toBe(
    'File: /src/a.ts, line 58\nAuthor: Ana\nLink: https://pr?discussionId=7\n\nRename this\n\nReply from Luis:\nTo what?',
  )
})

test('leaves the file out of a general comment, and numbers a list', () => {
  expect(describeThreads([thread(1, 'Ana', 'First'), thread(2, 'Luis', 'Second')], ({ id }) => `#${id}`)).toBe(
    '### Comment 1\nAuthor: Ana\nLink: #1\n\nFirst\n\n### Comment 2\nAuthor: Luis\nLink: #2\n\nSecond',
  )
})

test('asks to resolve open findings and human comments, not summaries, own notes or closed threads', () => {
  const threads = [
    thread(1, 'Ana', 'Rename this'),
    thread(2, 'Cursor', FINDING, { file: { path: '/a.ts', line: 1 } }),
    thread(3, 'Cursor', 'Cursor Bugbot has reviewed your changes and found 1 potential issue.'),
    thread(4, 'Me', 'Wait for the core PR'),
    thread(5, 'Ana', 'Done already', { status: 'fixed' }),
  ]
  expect(threadsToResolve(threads, 'Me', ['Cursor']).map(({ id }) => id)).toEqual([1, 2])
})

test('says what each branch did to a file in conflict', () => {
  const conflicts: Conflict[] = [
    { path: '/app.js', changes: { source: 'edited', target: 'deleted' } },
    { path: '/lib', changes: { source: 'a directory', target: 'a file' } },
    { path: '/odd.js', changes: null },
  ]
  expect(describeConflicts(conflicts, 'feature/x', 'main')).toBe(
    '- /app.js: edited on feature/x, deleted on main\n- /lib: a directory on feature/x, a file on main\n- /odd.js: in conflict between feature/x and main',
  )
})

test('describes each failed build, and says so when it left no message', () => {
  expect(
    describeFailures([
      { name: 'CI', url: 'https://build/1', details: ['Test:', '2 failed'] },
      { name: 'Lint', url: 'https://build/2', details: [] },
    ]),
  ).toBe('### CI\nhttps://build/1\n\n```\nTest:\n2 failed\n```\n\n### Lint\nhttps://build/2\n\nThe build gave no error message.')
})

test('fills a template with the pull request and leaves unknown names alone', () => {
  const pr = { id: 42, title: 'Add x', sourceRef: 'refs/heads/feature/x', targetRef: 'refs/heads/main' } as PullRequest
  expect(fillTemplate('{{prId}} {{title}} {{prUrl}} {{sourceBranch}} {{targetBranch}} {{nope}}', pullRequestValues(pr, 'https://pr'))).toBe(
    '42 Add x https://pr feature/x main {{nope}}',
  )
})
