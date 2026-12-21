import { expect, test } from 'vitest'
import { countTabs, isSet, matches, NO_FILTER, ownTabs, type PrFacts, type PrFilter } from './prFilter'

const NOW = Date.parse('2026-12-14T12:00:00Z')
const daysAgo = (days: number) => new Date(NOW - days * 24 * 60 * 60 * 1000).toISOString()
const pr = (over: Partial<PrFacts> = {}): PrFacts => ({ tags: [], conflicts: false, openComments: false, updated: daysAgo(0), ...over })
const UNKNOWN: PrFacts = { tags: undefined, conflicts: undefined, openComments: undefined, updated: undefined }
const passes = (filter: Partial<PrFilter>, facts: PrFacts) => matches({ ...NO_FILTER, ...filter }, facts, NOW)

test('an empty filter lets every PR through', () => {
  expect(isSet(NO_FILTER)).toBe(false)
  expect(passes({}, pr({ conflicts: true, openComments: true, tags: ['x'] }))).toBe(true)
})

test.each<Partial<PrFilter>>([{ tags: ['x'] }, { conflicts: false }, { openComments: false }, { updated: 'last-day' }])('%j counts as a filter', (filter) => {
  expect(isSet({ ...NO_FILTER, ...filter })).toBe(true)
})

test('one of several tags is enough', () => {
  expect(passes({ tags: ['3.4.0', 'hotfix'] }, pr({ tags: ['hotfix', 'ui'] }))).toBe(true)
  expect(passes({ tags: ['3.4.0', 'hotfix'] }, pr({ tags: ['ui'] }))).toBe(false)
  expect(passes({ tags: ['3.4.0'] }, pr())).toBe(false)
})

test.each(['conflicts', 'openComments'] as const)('%s can be asked for and ruled out', (fact) => {
  expect(passes({ [fact]: true }, pr({ [fact]: true }))).toBe(true)
  expect(passes({ [fact]: true }, pr({ [fact]: false }))).toBe(false)
  expect(passes({ [fact]: false }, pr({ [fact]: false }))).toBe(true)
  expect(passes({ [fact]: false }, pr({ [fact]: true }))).toBe(false)
})

test.each([
  ['last-day', 0.9, 1.1],
  ['last-3-days', 2.9, 3.1],
  ['last-7-days', 6.9, 7.1],
  ['last-30-days', 29, 31],
  ['over-7-days', 7.1, 6.9],
  ['over-30-days', 31, 29],
] as const)('%s takes a PR from %d days ago and not one from %d days ago', (updated, inside, outside) => {
  expect(passes({ updated }, pr({ updated: daysAgo(inside) }))).toBe(true)
  expect(passes({ updated }, pr({ updated: daysAgo(outside) }))).toBe(false)
})

test('a PR dated just ahead of a slow clock is recent', () => {
  expect(passes({ updated: 'last-day' }, pr({ updated: daysAgo(-0.01) }))).toBe(true)
  expect(passes({ updated: 'over-7-days' }, pr({ updated: daysAgo(-0.01) }))).toBe(false)
})

test('a PR must fit every part of the filter', () => {
  const filter: Partial<PrFilter> = { tags: ['x'], conflicts: true, updated: 'last-day' }
  expect(passes(filter, pr({ tags: ['x'], conflicts: true }))).toBe(true)
  expect(passes(filter, pr({ tags: ['x'], conflicts: false }))).toBe(false)
  expect(passes(filter, pr({ tags: ['y'], conflicts: true }))).toBe(false)
})

test('an unknown fact never hides a PR, and a known one still does', () => {
  const filter: Partial<PrFilter> = { tags: ['x'], conflicts: true, openComments: false, updated: 'last-day' }
  expect(passes(filter, UNKNOWN)).toBe(true)
  expect(passes(filter, { ...UNKNOWN, conflicts: false })).toBe(false)
})

const tabs = (prs: PrFacts[]) => countTabs(ownTabs(NOW), prs).map(({ label, count }) => `${label} ${count}`)

test('a section offers the views that have PRs', () => {
  expect(tabs([pr(), pr({ openComments: true }), pr({ openComments: true, conflicts: true })])).toEqual(['All 3', 'Open comments 2', 'Conflicts 1'])
  expect(tabs([pr(), pr({ conflicts: true })])).toEqual(['All 2', 'Conflicts 1'])
  expect(tabs([pr()])).toEqual(['All 1'])
  expect(tabs([])).toEqual([])
})

test('a PR whose facts are not known counts only under All', () => {
  expect(tabs([UNKNOWN, pr({ openComments: true })])).toEqual(['All 2', 'Open comments 1'])
})
