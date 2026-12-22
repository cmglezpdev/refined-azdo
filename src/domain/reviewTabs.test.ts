import { expect, test } from 'vitest'
import type { Thread, ThreadStatus, Vote } from './model'
import { countTabs } from './prFilter'
import { REVIEW_TABS, reviewTab, type ReviewFacts } from './reviewTabs'

const ME = 'AAAA-me'
const BOTS = ['Cursor']
const thread = (author: string, text: string, status: ThreadStatus = 'active'): Thread => ({
  id: 1,
  status,
  file: null,
  comments: [{ id: 1, author: { id: author, name: author, avatarUrl: null }, text, date: '2026-12-11T10:00:00Z' }],
})
const OPEN = thread('Ana', 'Rename this')
const MY_OPEN = thread(ME, 'Rename this')
const RESOLVED = thread('Ana', 'Rename this', 'fixed')
const BOT_SUMMARY = thread('Cursor', 'Cursor Bugbot has reviewed your changes and found no issues.')

const voted = (vote: Vote, threads?: Thread[]): ReviewFacts => ({ reviewers: [{ id: 'someone', vote: 'rejected' }, { id: ME, vote }], threads })
const tabOf = (facts: ReviewFacts, meId: string | null = ME) => reviewTab(facts, meId, BOTS)

test('the tabs have the names that Azure DevOps gives its own, each with a hint', () => {
  expect(REVIEW_TABS.map(({ label }) => label)).toEqual(['Active', 'Waiting for author', 'Reviewed'])
  for (const { hint } of REVIEW_TABS) expect(hint).not.toBe('')
})

test.each<[Vote, string]>([
  ['none', 'active'],
  ['approved', 'reviewed'],
  ['rejected', 'reviewed'],
])('a %s vote goes on %s, with or without comments', (vote, tab) => {
  expect(tabOf(voted(vote, [OPEN]))).toBe(tab)
  expect(tabOf(voted(vote, []))).toBe(tab)
  expect(tabOf(voted(vote))).toBe(tab)
})

test('waiting for the author stays on Waiting for author while a comment is open, mine too', () => {
  expect(tabOf(voted('waiting', [RESOLVED, OPEN]))).toBe('waiting')
  expect(tabOf(voted('waiting', [MY_OPEN]))).toBe('waiting')
})

test('waiting for the author goes back to Active when every comment is resolved, or only a bot summary is open', () => {
  expect(tabOf(voted('waiting', [RESOLVED]))).toBe('active')
  expect(tabOf(voted('waiting', [BOT_SUMMARY, RESOLVED]))).toBe('active')
  expect(tabOf(voted('waiting', []))).toBe('active')
})

test('a PR where I am no reviewer is Active, as one where I have not voted', () => {
  expect(tabOf({ reviewers: [{ id: 'someone', vote: 'waiting' }], threads: [OPEN] })).toBe('active')
  expect(tabOf({ reviewers: [], threads: undefined })).toBe('active')
})

test('my id matches in any case', () => {
  expect(tabOf(voted('approved'), ME.toUpperCase())).toBe('reviewed')
  expect(tabOf(voted('approved'), ME.toLowerCase())).toBe('reviewed')
})

test('the tab is unknown while a fact that it needs is', () => {
  expect(tabOf(voted('waiting'))).toBeUndefined()
  expect(tabOf({ reviewers: undefined, threads: [OPEN] })).toBeUndefined()
  expect(tabOf(voted('approved'), null)).toBeUndefined()
})

test('the counts take only the PRs whose tab is known', () => {
  const counts = countTabs(REVIEW_TABS, [voted('none'), voted('waiting', [OPEN]), voted('waiting'), voted('approved')].map((facts) => ({ reviewTab: tabOf(facts) })))
  expect(counts.map(({ label, count }) => `${label} ${count}`)).toEqual(['Active 1', 'Waiting for author 1', 'Reviewed 1'])
  expect(countTabs(REVIEW_TABS, [{ reviewTab: 'reviewed' }]).map(({ id }) => id)).toEqual(['reviewed'])
})
