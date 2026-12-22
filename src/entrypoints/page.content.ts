import { startPageBridge } from '@/bridge/page'
import { HOSTS } from '@/constants'

export default defineContentScript({
  matches: HOSTS,
  world: 'MAIN',
  main: startPageBridge,
})
