// What a session line offers a back-up: the targets, the reviewed tree and
// the line report, apart from the fold that builds the line.
import { Array as Arr, Option } from "effect"
import {
  BackUpToAttempt,
  BackUpToOpen,
  type BackUpTarget,
} from "../domain/events.ts"
import type { OpId, Revision } from "../domain/ids.ts"
import { Roles } from "../domain/roles.ts"
import {
  type LineReport,
  type LineStanding,
  OnCurrentLine,
  Superseded,
  Unfinished,
  Withdrawn,
} from "../domain/session-state.ts"
import { usable } from "./step-outcome.ts"
import {
  type LineAttempt,
  type SessionLine,
  attemptOf,
  isUnfinished,
  isWithdrawn,
} from "./session-line-model.ts"
import {
  currentLine,
  onCurrentLine,
  correctionsCounted,
} from "./session-line-walk.ts"

/**
 * The latest unfinished review launched from the position that is not
 * withdrawn.
 */
export const launchedReview = (line: SessionLine): Option.Option<LineAttempt> =>
  Arr.findLast(
    line.attempts,
    (attempt) =>
      attempt.role === Roles.Reviewer &&
      isUnfinished(attempt) &&
      !isWithdrawn(line, attempt.opId) &&
      samePoint(attempt.parent, line.position),
  )

/**
 * Whether two points of the line are the same: both the open, or the same
 * attempt.
 */
export const samePoint = (
  one: Option.Option<OpId>,
  other: Option.Option<OpId>,
): boolean =>
  Option.match(one, {
    onNone: () => Option.isNone(other),
    onSome: (opId) => Option.contains(other, opId),
  })

/**
 * The back-up targets (v0.2.0 design, "Back-up"; second review, findings 2
 * and 8): the open, then every usable finished attempt on the current
 * line, oldest first. A superseded, withdrawn, unfinished or unusable
 * attempt is never one.
 */
export const backUpTargets = (line: SessionLine): ReadonlyArray<BackUpTarget> =>
  Arr.prepend(
    Arr.map(
      Arr.filter(
        Arr.getSomes(
          Arr.map(currentLine(line), (opId) => attemptOf(line, opId)),
        ),
        isUsable,
      ),
      (attempt): BackUpTarget => new BackUpToAttempt({ opId: attempt.opId }),
    ),
    new BackUpToOpen(),
  )

/**
 * The reviewed tree (dogfood-8b owner ruling 3): the tree of an unfinished
 * review launched from the position and not withdrawn, if one runs or
 * was ended; otherwise of the nearest review at or before the position on
 * the current line; none when there is no such review. One rule for the
 * plain fold, `StepRetried` and `BackedUp` (second review, finding 1).
 */
export const reviewedTreeOf = (line: SessionLine): Option.Option<Revision> =>
  Option.match(launchedReview(line), {
    onSome: (review) => review.tree,
    onNone: () =>
      Option.flatMap(
        Arr.findLast(
          Arr.getSomes(
            Arr.map(currentLine(line), (opId) => attemptOf(line, opId)),
          ),
          (attempt) => attempt.role === Roles.Reviewer,
        ),
        (review) => review.tree,
      ),
  })

/**
 * Where one attempt stands: withdrawn, unfinished, on the current line
 * (`isCurrent`, computed once for the report), or superseded.
 */
export const standingOf = (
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

/** Whether a finished attempt's outcome lets the session go on from it. */
export const isUsable = (attempt: LineAttempt): boolean =>
  Option.exists(attempt.outcome, (outcome) => usable(attempt.role, outcome))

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
