import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FEATURE_GROUPS } from '../../../src/app/features.ts'
import { featureGroups } from './features.ts'

test('lists every feature that a copy from the store has, with the same name', () => {
  const listed = featureGroups.flatMap(({ features }) => features.map(({ name }) => name))
  const offered = FEATURE_GROUPS.flatMap(({ features }) => features.filter((one) => !one.githubOnly).map(({ label }) => label))
  // It is a choice of three in the settings, so it is not in the list of switches.
  assert.deepEqual(listed.toSorted(), [...offered, 'Close bot summaries'].toSorted())
})
