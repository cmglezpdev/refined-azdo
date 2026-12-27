import { parseChangelog } from '@/domain/changelog'
import markdown from '@@/CHANGELOG.md?raw'

/** The release notes, built into the extension so they always match the installed version and need no request. */
export const CHANGELOG = parseChangelog(markdown)
