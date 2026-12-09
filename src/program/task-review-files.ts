// The files of a task review, named in the state directory by its op id;
// the brief and the staged publications name them before the run does.
import type { OpId } from "../domain/ids.ts"

/**
 * The files of task review `opId` that exist before its reviewer starts, in
 * the state directory: `<stateDir>/task-review.<opId>.<kind>`.
 */
interface TaskReviewInputFiles {
  readonly opId: OpId
  /**
   * The task's published copy, which the brief's text and `taskSha256` come
   * from.
   */
  readonly task: string
  /**
   * The published copy of the include at `index` in the owner's order, counted
   * from 0 and named from 1.
   */
  readonly include: (index: number) => string
  /** The exact brief Codex receives. */
  readonly brief: string
}

/**
 * The files of task review `opId`, all in the state directory:
 * `<stateDir>/task-review.<opId>.<kind>`.
 */
export interface TaskReviewFiles extends TaskReviewInputFiles {
  /** The published raw output. */
  readonly raw: string
  /** Where the raw output streams while Codex runs. */
  readonly streaming: string
  /** The published handoff: the final message, empty when Codex wrote none. */
  readonly handoff: string
  /**
   * The published final message: what Codex wrote to its staging file, empty
   * when it wrote nothing (correction 3, finding F5).
   */
  readonly lastMessage: string
  /**
   * Where Codex writes its final message, before it is published at
   * `lastMessage` (correction 1, finding F9).
   */
  readonly lastMessageStaging: string
  /**
   * The findings draft, with qualified ids, published when the record carries
   * findings.
   */
  readonly draft: string
  /** The published copy of the review's Codex rollout. */
  readonly rollout: string
  /**
   * The findings a review its reviewer marked incomplete reported, in the
   * findings draft's format (owner ruling R3 of dogfood-33).
   */
  readonly incompleteFindings: string
}

/** The files of task review `opId` in `stateDir` (design review M1). */
export const taskReviewFilesOf = (
  stateDir: string,
  opId: OpId,
): TaskReviewFiles => {
  const stem = `${stateDir}/task-review.${opId}`
  return {
    opId,
    task: `${stem}.task.md`,
    include: (index) => `${stem}.include-${String(index + 1)}`,
    brief: `${stem}.brief.md`,
    raw: `${stem}.raw.jsonl`,
    streaming: `${stem}.raw.jsonl.streaming`,
    handoff: `${stem}.handoff.md`,
    lastMessage: `${stem}.last-message.txt`,
    lastMessageStaging: `${stem}.last-message.txt.streaming`,
    draft: `${stem}.findings-draft.md`,
    rollout: `${stem}.rollout.jsonl`,
    incompleteFindings: `${stem}.incomplete-findings.md`,
  }
}
