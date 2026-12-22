/*
 * What we assume about the bots that review pull requests: Cursor Bugbot, Copilot, Claude and Codex. These
 * match their English wording, which changes when they change it. Teach a new bot here.
 */

/** The display names that the `reviewBots` setting starts with. */
export const DEFAULT_REVIEW_BOTS = ['Cursor']

/** The first comment of a bot's "I reviewed this" or summary thread. */
export const REVIEW_SUMMARY = /\bhas reviewed your changes\b|^\W*(pr|pull request) summary\b|CURSOR_SUMMARY/im

/** A finding, which is never a summary. */
export const FINDING = /\b(low|medium|high|critical) severity\b/i

/** The text of the links that a bot adds to open a finding in a tool, such as "Fix in Cursor". */
export const FIX_LABEL = '(?:fix|open|view) (?:(?:it|this|all) )?(?:in|with) (?:cursor|web|claude|codex|copilot)[^\\]<]*'

/** The line that a bot signs a comment with. */
export const REVIEWED_BY = '^(?:<\\w+>)*[^\\w\\n]*Reviewed by [^\\n]*\\b(?:bugbot|bot|copilot|claude|codex)\\b[^\\n]*$'
