import { expect, test } from 'vitest'
import { parseOrg } from './org'

test.each([
  ['https://dev.azure.com/acme', { name: 'acme', url: 'https://dev.azure.com/acme' }],
  ['https://dev.azure.com/acme/', { name: 'acme', url: 'https://dev.azure.com/acme' }],
  ['https://dev.azure.com/acme/Shop%20App/_git/web/pullrequest/42?_a=files', { name: 'acme', url: 'https://dev.azure.com/acme' }],
  ['dev.azure.com/acme', { name: 'acme', url: 'https://dev.azure.com/acme' }],
  ['  https://DEV.azure.com/Acme-Lab  ', { name: 'Acme-Lab', url: 'https://dev.azure.com/Acme-Lab' }],
  ['https://acme.visualstudio.com', { name: 'acme', url: 'https://acme.visualstudio.com' }],
  ['https://acme.visualstudio.com/DefaultCollection/Shop/_git/web', { name: 'acme', url: 'https://acme.visualstudio.com' }],
  ['http://acme.visualstudio.com/', { name: 'acme', url: 'https://acme.visualstudio.com' }],
  ['acme.visualstudio.com', { name: 'acme', url: 'https://acme.visualstudio.com' }],
])('reads %s', (address, org) => {
  expect(parseOrg(address)).toEqual(org)
})

test.each(['', 'acme', 'https://dev.azure.com', 'https://dev.azure.com/', 'https://example.com/acme', 'https://a.b.visualstudio.com', 'https://visualstudio.com', 'not a url'])(
  'finds no organization in "%s"',
  (address) => {
    expect(parseOrg(address)).toBeNull()
  },
)
