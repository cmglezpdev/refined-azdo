import { FINDING, REVIEW_SUMMARY } from './bots'
import type { Person, Thread } from './model'

export const isOpen = (thread: Thread) => thread.status === 'active' || thread.status === 'pending'

/** The names of everyone who wrote in these threads, by lower-case user id, as `excerpt` needs them. */
export const authorNames = (threads: Thread[]): ReadonlyMap<string, string> =>
  new Map(threads.flatMap((thread) => thread.comments).map(({ author }) => [author.id.toLowerCase(), author.name]))

export type AuthorKind = 'me' | 'bot' | 'person'

export interface AuthorGroup {
  person: Person
  kind: AuthorKind
  threads: Thread[]
}

const KIND_ORDER: Record<AuthorKind, number> = { person: 0, bot: 1, me: 2 }

export function groupByAuthor(threads: Thread[], meId: string | null, bots: string[]): AuthorGroup[] {
  const groups = new Map<string, AuthorGroup>()
  for (const thread of threads) {
    const person = thread.comments[0].author
    const group = groups.get(person.id) ?? { person, kind: authorKind(person, meId, bots), threads: [] }
    group.threads.push(thread)
    groups.set(person.id, group)
  }
  return [...groups.values()].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || b.threads.length - a.threads.length)
}

export const isBot = (person: Person, bots: string[]) =>
  bots.some((bot) => bot.trim().toLowerCase() === person.name.trim().toLowerCase())

const authorKind = (person: Person, meId: string | null, bots: string[]): AuthorKind =>
  person.id === meId ? 'me' : isBot(person, bots) ? 'bot' : 'person'

/** A bot's "I reviewed this" or summary comment, never a finding: it has no file, no severity and no human reply. */
export const isReviewBotSummary = (thread: Thread, bots: string[]) =>
  isOpen(thread) &&
  thread.file === null &&
  thread.comments.every((comment) => isBot(comment.author, bots)) &&
  REVIEW_SUMMARY.test(thread.comments[0].text) &&
  !FINDING.test(thread.comments[0].text)
