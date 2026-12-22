import { showGithubIcon } from '@/app/icon'
import { watchForUpdates } from '@/app/updates'
import { dropOldCommits } from '@/azdo/commitCache'
import { answerOtherOrg } from '@/azdo/otherOrg'
import { answerOpenTokenForm } from '@/azdo/tokens'

export default defineBackground(() => {
  browser.action.onClicked.addListener(() => browser.runtime.openOptionsPage())
  browser.runtime.onStartup.addListener(() => void dropOldCommits())
  answerOtherOrg()
  answerOpenTokenForm()
  watchForUpdates()
  showGithubIcon()
})
