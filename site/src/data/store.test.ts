import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseStoreVersion } from './store.ts'

test('reads the version of the extension, not the one of the XML or the protocol', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?><gupdate protocol="2.0"><app status="ok"><updatecheck codebase="https://x/JIB_0_4_0_0.crx" status="ok" version="0.4.0"/></app></gupdate>`
  assert.equal(parseStoreVersion(xml), '0.4.0')
})

test('gives nothing when the store has no version to offer', () => {
  assert.equal(parseStoreVersion('<?xml version="1.0"?><gupdate><app status="error-unknownApplication"/></gupdate>'), null)
})
