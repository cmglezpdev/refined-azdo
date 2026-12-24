import { fetchStoreVersion, STORE_VERSION_PATH } from '@/data/store'

// The page is built with the version of that day. The store can have a newer one, and a new
// version of the extension does not deploy the page again.
const version = await fetchStoreVersion(STORE_VERSION_PATH)

if (version)
  for (const element of document.querySelectorAll<HTMLElement>('[data-store-version]')) {
    element.querySelector('b')!.textContent = version
    element.hidden = false
  }
