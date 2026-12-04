// The line report status shows: each attempt of a session line with where
// it stands, apart from the fold that builds the line.
import { Array as Arr } from "effect"
import type { OpId } from "../domain/ids.ts"
import {
  type LineReport,
  type LineStanding,
  OnCurrentLine,
  Superseded,
  Unfinished,
  Withdrawn,
} from "../domain/session-line.ts"
import {
  type LineAttempt,
  type SessionLine,
  isUnfinished,
  isWithdrawn,
} from "./session-line-model.ts"
import { correctionsCounted, onCurrentLine } from "./session-line-walk.ts"

/**
 * The line as status shows it (dogfood-8b, "Status"): the position, every
 * attempt in log order with its parent and where it stands, and the
 * corrections counted beside the session's `limit`.
 */
export const lineReport = (line: SessionLine, limit: number): LineReport => {
  const isCurrent = onCurrentLine(line)
  return {
    position: line.position,
    attempts: Arr.map(line.attempts, (attempt) => ({
      opId: attempt.opId,
      parent: attempt.parent,
      standing: standingOf(line, isCurrent, attempt),
    })),
    corrections: correctionsCounted(line),
    limit,
  }
}

/**
 * Where one attempt stands: withdrawn, unfinished, on the current line
 * (`isCurrent`, computed once for the report), or superseded.
 */
const standingOf = (
  line: SessionLine,
  isCurrent: (opId: OpId) => boolean,
  attempt: LineAttempt,
): LineStanding =>
  isWithdrawn(line, attempt.opId)
    ? new Withdrawn()
    : isUnfinished(attempt)
      ? new Unfinished()
      : isCurrent(attempt.opId)
        ? new OnCurrentLine()
        : new Superseded()
