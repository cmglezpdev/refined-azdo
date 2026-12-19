import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(__dirname, '..')
const SRC = join(ROOT, 'src')

const read = (path: string) => readFileSync(path, 'utf8')
const shown = (path: string) => relative(ROOT, path)
const sources = (pattern: RegExp) =>
  readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .map((path) => join(SRC, path))
    .filter((path) => pattern.test(path) && !path.endsWith('.test.ts'))

const IMPORT = /(?:^|\n)\s*(?:import|export)\s(?:[^'"]*?\sfrom\s*)?['"]([^'"]+)['"]/g
const importsOf = (path: string) => [...read(path).matchAll(IMPORT)].map((match) => match[1]!)

function resolveImport(from: string, specifier: string): string | null {
  const base = specifier.startsWith('@/') ? join(SRC, specifier.slice(2)) : specifier.startsWith('.') ? resolve(dirname(from), specifier) : null
  if (base === null) return null
  return ['', '.ts', '.tsx', '/index.ts'].map((ending) => base + ending).find((path) => existsSync(path) && statSync(path).isFile()) ?? null
}

/** Every bare package that `entry` loads, directly or through our own files. */
function packagesLoadedBy(entry: string): Set<string> {
  const packages = new Set<string>()
  const seen = new Set<string>()
  const visit = (path: string) => {
    if (seen.has(path)) return
    seen.add(path)
    for (const specifier of importsOf(path)) {
      const local = resolveImport(path, specifier)
      if (local) visit(local)
      else if (!specifier.startsWith('.') && !specifier.startsWith('@/')) packages.add(specifier)
    }
  }
  visit(entry)
  return packages
}

describe('conventions', () => {
  it('the service worker loads no React, because it has no DOM to render into', () => {
    const react = [...packagesLoadedBy(join(SRC, 'entrypoints/background.ts'))].filter((name) => /^(react|react-dom|@tanstack\/react-query)(\/|$)/.test(name))
    expect(react, 'Something that background.ts imports pulls in React. Move the React part out of that file.').toEqual([])
  })

  it('constants.ts imports nothing, because wxt.config.ts loads it without the @/ alias', () => {
    expect(importsOf(join(SRC, 'constants.ts'))).toEqual([])
  })

  it('the domain imports no package with side effects on the page', () => {
    const PURE = /^(diff|material-icon-theme\/.*|\..*|@\/constants)$/
    const found = sources(/\/domain\/[^/]+\.ts$/).flatMap((path) => importsOf(path).filter((name) => !PURE.test(name)).map((name) => `${shown(path)}: ${name}`))
    expect(found, 'src/domain is pure logic. Put code that needs these packages in src/azdo, src/app or a feature.').toEqual([])
  })

  it('only the Azure DevOps client and the update check call fetch', () => {
    const ALLOWED = ['src/azdo/client.ts', 'src/app/updates.ts']
    const found = sources(/\.tsx?$/)
      .filter((path) => /\bfetch\(/.test(read(path)))
      .map(shown)
      .filter((path) => !ALLOWED.includes(path))
    expect(found, 'Call Azure DevOps through src/azdo/client.ts, which also parses the answer into domain types.').toEqual([])
  })

  it('names a data-azx-* attribute only in MARK or ATTR', () => {
    const ALLOWED = ['src/constants.ts', 'src/bridge/protocol.ts']
    const found = sources(/\.tsx?$/)
      .filter((path) => read(path).includes('data-azx-'))
      .map(shown)
      .filter((path) => !ALLOWED.includes(path))
    expect(found, 'Add the attribute to MARK in src/constants.ts, or to ATTR in src/bridge/protocol.ts when the page script writes it.').toEqual([])
  })

  it('writes a literal color only as a token or as the fallback of an Azure DevOps variable', () => {
    const COLOR = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\(\s*[\d.]/gi
    const found = sources(/\.css$/).flatMap((path) => {
      const css = withoutVarCalls(read(path).replace(/\/\*[\s\S]*?\*\//g, ''))
      return css
        .split(/[;{}]/)
        .filter((declaration) => !/^\s*--[\w-]+\s*:/.test(declaration))
        .flatMap((declaration) => declaration.match(COLOR) ?? [])
        .map((color) => `${shown(path)}: ${color}`)
    })
    expect(found, 'Take the color from an Azure DevOps variable, as var(--name, fallback), so light and dark themes both work.').toEqual([])
  })

  it('finds page elements by structure, not by text that a translation changes', () => {
    const TEXT_ATTRIBUTE = /\[(aria-label|title|alt|placeholder)\s*[~|^$*]?=/
    const TEXT_COMPARE = /(textContent|innerText|nodeValue)[^;]*(===|!==|\.test\(|\.includes\(|\.startsWith\(|\.endsWith\(|\.match\()|(\.test|\.match)\([^)]*(textContent|innerText|nodeValue)/
    const found = sources(/\.(tsx?|css)$/).flatMap((path) =>
      read(path)
        .split('\n')
        .map((line, index) => ({ line: line.replace(/[!=]==\s*''/g, ''), at: `${shown(path)}:${index + 1}` }))
        .filter(({ line }) => TEXT_ATTRIBUTE.test(line) || TEXT_COMPARE.test(line))
        .map(({ at }) => at),
    )
    expect(found, 'Azure DevOps shows these words in the language of the user. Find the element by a data-azx-* mark, a repos-* class, a __bolt-* id or a role.').toEqual([])
  })

  it('the install scripts download the zip that the build makes', () => {
    const { name } = JSON.parse(read(join(ROOT, 'package.json'))) as { name: string }
    expect(read(join(ROOT, 'install.sh'))).toContain(`${name}-$version-chrome.zip`)
    expect(read(join(ROOT, 'install.ps1'))).toContain(`'*-chrome.zip'`)
  })
})

/** Drops each `var(...)`, with its nested parentheses, so the fallbacks inside it count as allowed. */
function withoutVarCalls(css: string): string {
  let out = ''
  for (let index = 0; index < css.length; index++) {
    if (!css.startsWith('var(', index)) {
      out += css[index]
      continue
    }
    let depth = 0
    for (index += 3; index < css.length; index++) {
      if (css[index] === '(') depth++
      else if (css[index] === ')' && --depth === 0) break
    }
  }
  return out
}
