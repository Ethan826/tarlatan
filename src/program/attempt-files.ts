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
}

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
  }
}
