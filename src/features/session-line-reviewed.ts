// The reviewed tree of a session line: the tree a retry or a back-up
// resumes from, apart from the fold that builds the line.
import { Array as Arr, Option } from "effect"
import type { OpId, Revision } from "../domain/ids.ts"
import { Roles } from "../domain/roles.ts"
import {
  type LineAttempt,
  type SessionLine,
  attemptOf,
  isUnfinished,
  isWithdrawn,
} from "./session-line-model.ts"
import { currentLine } from "./session-line-walk.ts"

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
 * The latest unfinished review launched from the position that is not
 * withdrawn.
 */
const launchedReview = (line: SessionLine): Option.Option<LineAttempt> =>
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
const samePoint = (
  one: Option.Option<OpId>,
  other: Option.Option<OpId>,
): boolean =>
  Option.match(one, {
    onNone: () => Option.isNone(other),
    onSome: (opId) => Option.contains(other, opId),
  })
