import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { defineConfig } from 'wxt'
import { HOSTS } from './src/constants'

const require = createRequire(import.meta.url)
const ICON_THEME = require.resolve('material-icon-theme/dist/material-icons.json')
const { iconDefinitions } = require(ICON_THEME) as { iconDefinitions: Record<string, { iconPath: string }> }

const keepIconsOutOfSummary = (listed: { fileName: string }[]) => {
  listed.splice(0, Infinity, ...listed.filter(({ fileName }) => !fileName.startsWith('file-icons/')))
}

export default defineConfig({
  srcDir: 'src',
  publicDir: 'public',
  outDir: process.env.AZX_OUT_DIR ?? '.output',
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Refined AzDO',
    description: 'A faster pull request workflow for Azure DevOps.',
    permissions: ['storage', 'alarms'],
    host_permissions: HOSTS,
    icons: { 16: 'icon-16.png', 48: 'icon-48.png', 128: 'icon-128.png' },
    action: { default_title: 'Refined AzDO settings' },
    web_accessible_resources: [{ resources: ['file-icons/*.svg'], matches: HOSTS }],
  },
  hooks: {
    'prepare:publicPaths': (_, paths) => {
      paths.push({ type: 'templateLiteral', path: 'file-icons/${string}.svg' })
    },
    'build:publicAssets': (_, files) => {
      const from = dirname(ICON_THEME)
      for (const [name, { iconPath }] of Object.entries(iconDefinitions)) {
        files.push({ absoluteSrc: resolve(from, iconPath), relativeDest: `file-icons/${name}.svg` })
      }
      files.push({ absoluteSrc: resolve(from, '../LICENSE'), relativeDest: 'file-icons/LICENSE' })
    },
    'build:done': (_, { publicAssets }) => keepIconsOutOfSummary(publicAssets),
  },
})
