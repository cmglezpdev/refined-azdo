export interface Person {
  id: string
  name: string
  avatarUrl: string | null
}

export interface RepoRef {
  orgUrl: string
  project: string
  repo: string
}

export type ThreadStatus = 'active' | 'pending' | 'fixed' | 'wontFix' | 'closed' | 'byDesign' | 'unknown'

export interface Comment {
  id: number
  author: Person
  text: string
  date: string
}

export interface Thread {
  id: number
  status: ThreadStatus
  file: { path: string; line: number | null } | null
  comments: readonly [Comment, ...Comment[]]
}

export interface PullRequest {
  id: number
  repoRef: RepoRef
  repoId: string
  projectId: string
  title: string
  /** Azure DevOps cuts this at 400 characters in a list of pull requests. */
  description: string
  status: 'active' | 'completed' | 'abandoned'
  tags: string[]
  isDraft: boolean
  hasConflicts: boolean
  /** Someone set it to complete once every required policy passes. */
  autoComplete: boolean
  /** How many reviewers voted each way. Reviewers who did not vote are not counted. */
  votes: Votes
  reviewers: Reviewer[]
  /** Reviewers marked required on the PR. Azure DevOps blocks the merge until each one approves, with or without a branch policy. */
  requiredReviewers: RequiredReviewer[]
  author: Person
  sourceRef: string
  targetRef: string
  sourceCommit: string
  targetCommit: string
}

/** Approved covers approved with suggestions. */
export type Vote = 'approved' | 'waiting' | 'rejected' | 'none'

export interface Reviewer {
  id: string
  vote: Vote
}

export interface RequiredReviewer {
  name: string
  vote: 'approved' | 'rejected' | 'none'
}

export interface Votes {
  approved: number
  waiting: number
  rejected: number
}

/** The branch policies that block the merge, by how they stand. */
export interface RequiredChecks {
  passed: number
  failed: number
  running: number
}

export type Change = 'added' | 'edited' | 'deleted' | 'renamed' | 'a file' | 'a directory'

export interface Conflict {
  path: string
  /** What each branch made of the file. Null when Azure DevOps does not say it in those terms. */
  changes: { source: Change; target: Change } | null
}

export interface Commit {
  id: string
  author: string
  date: string
  message: string
}

export type FileMap = ReadonlyMap<string, string | null>

export const branchName = (ref: string) => ref.replace(/^refs\/heads\//, '')
