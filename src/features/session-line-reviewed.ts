// The reviewed tree of a session line: the tree a retry or a back-up
// resumes from, apart from the fold that builds the line.
import { Array as Arr, Option } from "effect"
import type { OpId, Revision } from "../domain/ids.ts"
import { Roles } from "../domain/roles.ts"
import type { ReviewedPoint } from "../domain/session-state.ts"
import { usable } from "./step-outcome.ts"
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
  Option.map(reviewedPointOf(line), (point) => point.tree)

/**
 * The review {@link reviewedTreeOf} selects, with its tree: its `opId` is
 * the cutoff of the changes logged since it (dogfood-25 owner ruling 1),
 * kept with the tree so that a later review of the same tree cannot move
 * the cutoff. None when that review was never handed a tree.
 */
export const reviewedPointOf = (
  line: SessionLine,
): Option.Option<ReviewedPoint> =>
  Option.flatMap(
    Option.orElse(launchedReview(line), () =>
      Arr.findLast(
        lineAttemptsOf(line),
        (attempt) => attempt.role === Roles.Reviewer,
      ),
    ),
    pointOf,
  )

/**
 * The last usable review on the current line, with the tree it was
 * handed: the base of a `since-last` review (client selection design,
 * "Launch"). None with no such review, or when its tree was never handed,
 * which no log tarlatan writes holds.
 */
export const lastReviewOf = (line: SessionLine): Option.Option<ReviewedPoint> =>
  Option.flatMap(Arr.findLast(lineAttemptsOf(line), isUsableReview), pointOf)

/** A review with its tree, when it was handed one. */
const pointOf = (review: LineAttempt): Option.Option<ReviewedPoint> =>
  Option.map(review.tree, (tree) => ({ opId: review.opId, tree }))

/** The line's attempts on its current line, oldest first. */
const lineAttemptsOf = (line: SessionLine): ReadonlyArray<LineAttempt> =>
  Arr.getSomes(Arr.map(currentLine(line), (opId) => attemptOf(line, opId)))

/** Whether a line attempt is a review that finished usable. */
const isUsableReview = (attempt: LineAttempt): boolean =>
  attempt.role === Roles.Reviewer &&
  Option.exists(attempt.outcome, (outcome) => usable(Roles.Reviewer, outcome))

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
