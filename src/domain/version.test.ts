import { expect, test } from 'vitest'
import { isNewer, parseRelease } from './version'

test('a later release is newer, part by part as numbers', () => {
  expect(isNewer('0.2.0', '0.1.0')).toBe(true)
  expect(isNewer('0.1.1', '0.1.0')).toBe(true)
  expect(isNewer('1.0.0', '0.9.9')).toBe(true)
  expect(isNewer('0.10.0', '0.9.0')).toBe(true)
  expect(isNewer('0.1.0.1', '0.1.0')).toBe(true)
})

test('the same release, or one behind a local build, is not newer', () => {
  expect(isNewer('0.1.0', '0.1.0')).toBe(false)
  expect(isNewer('0.1', '0.1.0')).toBe(false)
  expect(isNewer('0.1.0', '0.2.0')).toBe(false)
  expect(isNewer('0.9.0', '0.10.0')).toBe(false)
})

const RELEASE = 'https://github.com/cmglezpdev/refined-azdo/releases/tag/v0.2.0'

test('reads the version from the tag, with or without its v', () => {
  expect(parseRelease({ tag_name: 'v0.2.0', html_url: RELEASE, body: 'notes' })).toEqual({ version: '0.2.0', url: RELEASE })
  expect(parseRelease({ tag_name: '1.0', html_url: RELEASE })).toEqual({ version: '1.0', url: RELEASE })
})

test('an answer that is not a plain release is no release', () => {
  expect(parseRelease({ tag_name: 'v0.2.0-beta', html_url: RELEASE })).toBeNull()
  expect(parseRelease({ tag_name: 'nightly', html_url: RELEASE })).toBeNull()
  expect(parseRelease({ tag_name: 'v0.2.0', html_url: 'javascript:alert(1)' })).toBeNull()
  expect(parseRelease({ message: 'Not Found' })).toBeNull()
  expect(parseRelease(null)).toBeNull()
})
