import type { PullRequest, RepoRef } from '@/domain/model'
import { AzdoError, getPullRequest, TokenRejected } from './client'
import { tokenFor } from './tokens'

/**
 * A page cannot read another organization, because of CORS. The service worker can, with that organization's
 * own sign-in, or with the token that the user saved for it.
 */
interface Question {
  type: 'azx:pull-request'
  repoRef: RepoRef
  prId: number
}

type Answer = { kind: 'pr'; pr: PullRequest } | { kind: 'token-rejected' } | { kind: 'failed'; status: number | null; message: string }

function toAnswer(error: Error): Answer {
  if (error instanceof TokenRejected) return { kind: 'token-rejected' }
  return { kind: 'failed', status: error instanceof AzdoError ? error.status : null, message: error.message }
}

const ORG_URL = /^https:\/\/(?:[\w-]+\.visualstudio\.com|dev\.azure\.com\/[\w-]+)$/i

const isQuestion = (message: unknown): message is Question => {
  const { type, repoRef, prId } = (message ?? {}) as Partial<Question>
  return type === 'azx:pull-request' && ORG_URL.test(repoRef?.orgUrl ?? '') && Number.isInteger(prId)
}

/** A token that stopped working must not hide a status that the sign-in can still read. */
async function readPullRequest(repoRef: RepoRef, prId: number): Promise<PullRequest> {
  const token = await tokenFor(repoRef.orgUrl)
  if (!token) return getPullRequest(repoRef, prId)
  try {
    return await getPullRequest(repoRef, prId, token)
  } catch (error) {
    if (!(error instanceof TokenRejected)) throw error
    return getPullRequest(repoRef, prId).catch(() => Promise.reject(error))
  }
}

export function answerOtherOrg() {
  browser.runtime.onMessage.addListener((message: unknown, _, sendResponse: (answer: Answer) => void) => {
    if (!isQuestion(message)) return
    const { repoRef, prId } = message
    readPullRequest(repoRef, prId).then(
      (pr) => sendResponse({ kind: 'pr', pr }),
      (error: Error) => sendResponse(toAnswer(error)),
    )
    // Keeps the channel open until the answer.
    return true
  })
}

export async function getPullRequestFromOtherOrg(repoRef: RepoRef, prId: number): Promise<PullRequest> {
  const answer = await browser.runtime.sendMessage<Question, Answer>({ type: 'azx:pull-request', repoRef, prId })
  switch (answer.kind) {
    case 'pr':
      return answer.pr
    case 'token-rejected':
      throw new TokenRejected()
    case 'failed':
      throw answer.status === null ? new Error(answer.message) : new AzdoError(answer.status, answer.message)
  }
}
