import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { entriesSince, parseChangelog } from './changelog'

const CHANGELOG = `# Changelog

## [0.4.0](https://github.com/cmglezpdev/refined-azdo/compare/v0.3.1...v0.4.0) (2026-12-22)


### Features

* **pr-list:** sort Assigned to me by open comments ([#27](https://github.com/cmglezpdev/refined-azdo/issues/27)) ([e496b48](https://github.com/cmglezpdev/refined-azdo/commit/e496b48c7057f68613cd5dfee1e4f2652f2f4d10))
* **settings:** an orange icon and the settings page tell the copy from GitHub apart from the store one ([#26](https://github.com/cmglezpdev/refined-azdo/issues/26)) ([3a9c6fe](https://github.com/cmglezpdev/refined-azdo/commit/3a9c6fea7d486ef19660e0378caf7b9a891ff7e1))

## [0.3.1](https://github.com/cmglezpdev/refined-azdo/compare/v0.3.0...v0.3.1) (2026-12-18)


### Bug Fixes

* **updates:** a copy from the Chrome Web Store leaves its updates to the store ([#21](https://github.com/cmglezpdev/refined-azdo/issues/21)) ([dd7cac8](https://github.com/cmglezpdev/refined-azdo/commit/dd7cac84cdf0b7c9b1cacfc228b9ff673a0ab7e2))

## 0.1.0 (2026-12-14)


### Features

* add target branch, prompt, stack and filter tools to the PR page ([a2b32d1](https://github.com/cmglezpdev/azdo-browser-extension/commit/a2b32d1ac4dbbef409ac7ea6371c0c9297be1cf3))
* **pr-page:** fold resolved comments and pushes on the overview ([#4](https://github.com/cmglezpdev/azdo-browser-extension/issues/4)) ([857cd5e](https://github.com/cmglezpdev/azdo-browser-extension/commit/857cd5e6a9c20631d78ac18a22a549653813d322))


### Performance Improvements

* load faster ([1234567](https://github.com/cmglezpdev/refined-azdo/commit/1234567))
`

test('reads each version, its date, and its features and fixes, newest first', () => {
  expect(parseChangelog(CHANGELOG)).toEqual([
    {
      version: '0.4.0',
      date: '2026-12-22',
      features: [
        { area: 'pr-list', text: 'Sort Assigned to me by open comments' },
        { area: 'settings', text: 'An orange icon and the settings page tell the copy from GitHub apart from the store one' },
      ],
      fixes: [],
    },
    {
      version: '0.3.1',
      date: '2026-12-18',
      features: [],
      fixes: [{ area: 'updates', text: 'A copy from the Chrome Web Store leaves its updates to the store' }],
    },
    {
      version: '0.1.0',
      date: '2026-12-14',
      features: [
        { area: '', text: 'Add target branch, prompt, stack and filter tools to the PR page' },
        { area: 'pr-page', text: 'Fold resolved comments and pushes on the overview' },
      ],
      fixes: [],
    },
  ])
})

test('keeps parentheses that are part of the text', () => {
  const [entry] = parseChangelog('## [1.0.0](https://x) (2027-01-01)\n### Bug Fixes\n* **blame:** keep the note (and its date) after the line ([#9](https://x/9))\n')
  expect(entry!.fixes).toEqual([{ area: 'blame', text: 'Keep the note (and its date) after the line' }])
})

test('two commits with the same message make one note', () => {
  const line = '* **pr-list:** filter by tag ([d9a13d1](https://x/d9a13d1))\n'
  const [entry] = parseChangelog(`## 0.1.0 (2026-12-14)\n### Features\n${line}${line.replace('d9a13d1', '396fade')}`)
  expect(entry!.features).toEqual([{ area: 'pr-list', text: 'Filter by tag' }])
})

test('the CHANGELOG.md of the repository has the version in package.json first', () => {
  const [latest] = parseChangelog(readFileSync('CHANGELOG.md', 'utf8'))
  expect(latest!.version).toBe(JSON.parse(readFileSync('package.json', 'utf8')).version)
  expect(latest!.features.length + latest!.fixes.length).toBeGreaterThan(0)
})

test('the versions after the one seen last, up to the installed one', () => {
  const entries = parseChangelog(CHANGELOG)
  const versions = (lastSeen: string, installed: string) => entriesSince(entries, lastSeen, installed).map(({ version }) => version)
  expect(versions('0.1.0', '0.4.0')).toEqual(['0.4.0', '0.3.1'])
  expect(versions('0.3.1', '0.4.0')).toEqual(['0.4.0'])
  expect(versions('0.1.0', '0.3.1')).toEqual(['0.3.1'])
  expect(versions('0.4.0', '0.4.0')).toEqual([])
})
