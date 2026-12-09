// The files of one attempt and their names; both the run and the plans
// that read them need them, so they stand apart from the run.
import type { OpenSession } from "../domain/session-state.ts"

/** The files of one attempt, all in the state directory. */
export interface AttemptFiles {
  /**
   * The exact brief the client receives, named by
   * `BriefRecorded.briefPath`.
   */
  readonly brief: string
  /** The published raw output, named by `ReportRecorded.rawPath`. */
  readonly raw: string
  /** Where the raw output streams while the client runs. */
  readonly streaming: string
  /** The published handoff, named by `ReportRecorded.handoffPath`. */
  readonly handoff: string
  /**
   * Where a client that writes its final message to a file writes it
   * (Codex).
   */
  readonly lastMessage: string
  /**
   * The published copy of a review's Codex rollout, named by
   * `ReviewRolloutRecorded.rolloutPath` (dogfood-9).
   */
  readonly rollout: string
  /**
   * The findings a review its reviewer marked incomplete reported, in the
   * findings draft's format (owner ruling R3 of dogfood-33).
   */
  readonly incompleteFindings: string
}

/** The kind of an incomplete review's findings file (owner ruling R3). */
const incompleteFindingsKind = "incomplete-findings.md"

/**
 * Where `status` finds the incomplete-findings file of the review whose
 * handoff was recorded at `handoffPath`: beside it in the state directory,
 * `<directory>/<sessionId>.<opId>.incomplete-findings.md`, the name
 * {@link attemptFiles} gives (owner ruling R3).
 */
export const incompleteFindingsBeside = (
  handoffPath: string,
  sessionId: string,
  opId: string,
): string =>
  `${directoryOf(handoffPath)}/${sessionId}.${opId}.${incompleteFindingsKind}`

/** The directory part of `path`: all before its last `/`. */
const directoryOf = (path: string): string =>
  path.slice(0, path.lastIndexOf("/"))

/**
 * The attempt files of `opId` in `session`:
 * `<stateDir>/<sessionId>.<opId>.<kind>`.
 */
export const attemptFiles = (
  stateDir: string,
  session: OpenSession,
  opId: string,
): AttemptFiles => {
  const stem = `${stateDir}/${session.opened.sessionId}.${opId}`
  return {
    brief: `${stem}.brief.md`,
    raw: `${stem}.raw.jsonl`,
    streaming: `${stem}.raw.jsonl.streaming`,
    handoff: `${stem}.handoff.md`,
    lastMessage: `${stem}.last-message.txt`,
    rollout: `${stem}.rollout.jsonl`,
    incompleteFindings: `${stem}.${incompleteFindingsKind}`,
  }
}
