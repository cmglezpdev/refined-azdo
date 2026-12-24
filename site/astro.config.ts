import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'astro/config'
import vercel from './vercel.json' with { type: 'json' }

// The dev server follows the same rewrites as Vercel.
const proxy = Object.fromEntries(
  vercel.rewrites.map(({ source, destination }) => {
    const { origin, pathname, search } = new URL(destination)
    return [source, { target: origin, changeOrigin: true, rewrite: () => pathname + search }]
  }),
)

export default defineConfig({
  site: 'https://refined-azdo.cmglezp.dev',
  output: 'static',
  devToolbar: { enabled: false },
  vite: { plugins: [tailwindcss()], server: { proxy } },
})
