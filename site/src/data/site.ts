import { fetchStoreVersion, STORE_VERSION_URL } from './store'

/** Null when the store does not answer during the build. The page then shows no version until the browser reads it. */
export const version = await fetchStoreVersion(STORE_VERSION_URL)

export const links = {
  store: 'https://chromewebstore.google.com/detail/refined-azdo/jibefoecmllkdbgnmodladeepcpbjbfd',
  source: 'https://github.com/cmglezpdev/refined-azdo',
  changelog: 'https://github.com/cmglezpdev/refined-azdo/blob/main/CHANGELOG.md',
  privacy: 'https://github.com/cmglezpdev/refined-azdo/blob/main/PRIVACY.md',
  license: 'https://github.com/cmglezpdev/refined-azdo/blob/main/LICENSE',
  author: 'https://github.com/cmglezpdev',
  icons: 'https://github.com/material-extensions/vscode-material-icon-theme',
}

export const meta = {
  name: 'Refined AzDO',
  title: 'Refined AzDO · Better pull requests in Azure DevOps',
  description:
    'A free, open source browser extension for Azure DevOps. See what each pull request waits on, the order to merge them, blame on click, and every file in the repository.',
  imageAlt: 'The words “Azure DevOps, refined.” over a large switch that is on, next to a list of pull requests.',
}
