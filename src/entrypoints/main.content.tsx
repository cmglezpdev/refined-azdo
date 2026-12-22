import { createRoot } from 'react-dom/client'
import { App } from '@/app/App'
import '@/app/styles.css'
import { HOSTS } from '@/constants'

export default defineContentScript({
  matches: HOSTS,
  main(ctx) {
    const container = document.createElement('div')
    container.className = 'azx azx-root'
    document.body.append(container)
    const root = createRoot(container)
    const render = (href: string) => root.render(<App href={href} />)
    // The event comes before the page's URL changes, so `location.href` is still the old one here.
    ctx.addEventListener(window, 'wxt:locationchange', ({ newUrl }) => render(newUrl.href))
    ctx.onInvalidated(() => {
      root.unmount()
      container.remove()
    })
    render(location.href)
  },
})
