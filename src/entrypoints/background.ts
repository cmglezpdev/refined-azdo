import { showGithubIcon } from '@/app/icon'
import { watchForUpdates } from '@/app/updates'
import { dropOldCommits } from '@/azdo/commitCache'
import { answerOtherOrg } from '@/azdo/otherOrg'

export default defineBackground(() => {
  browser.action.onClicked.addListener(() => browser.runtime.openOptionsPage())
  browser.runtime.onStartup.addListener(() => void dropOldCommits())
  answerOtherOrg()
  watchForUpdates()
  showGithubIcon()
})
