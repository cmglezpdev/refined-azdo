// Takes public/og.png, the first screen of the page, and public/apple-touch-icon.png, its sign on blue.
// Run `pnpm images` after a change to the first screen. It uses the Playwright of the extension, so
// run `pnpm install` in the root of the repository first.
import { chromium } from '@playwright/test'
import { preview } from 'astro'

const out = new URL('../public/', import.meta.url).pathname
const server = await preview({ root: new URL('..', import.meta.url).pathname, logLevel: 'error', server: { port: 4599 } })
const browser = await chromium.launch()

try {
  // With less motion the page is already switched on.
  const card = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' })
  await card.goto(`http://localhost:${server.port}/`)
  await card.addStyleTag({
    content: `
      .sw .hero .wrap > nav, .sw .hero-text { display: none }
      .sw .hero h1 { margin-top: 44px }
      .sw .hero-body { margin-top: 40px }
      .sw .hero-switch { align-self: center }`,
  })
  await card.evaluate(() => document.fonts.ready)
  await card.screenshot({ path: `${out}og.png` })

  // iOS rounds the corners itself, so the blue fills the image.
  const sign = await card.locator('.mark svg').evaluate((svg) => svg.outerHTML)
  const icon = await browser.newPage({ viewport: { width: 180, height: 180 } })
  await icon.setContent(`<body style="margin:0;background:#0078d4;color:#fff">${sign}</body>`)
  await icon.screenshot({ path: `${out}apple-touch-icon.png` })
} finally {
  await browser.close()
  await server.stop()
}
