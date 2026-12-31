// Why an awaiting settlement's review does not count for it (dogfood-57
// ruling 2). The review explained is the last usable review on the current
// line launched after the settling change was logged, chosen by log order
// alone, also when its change list at launch lacks the change. The reason
// is the first that holds of: it was handed another tree than the current
// one (`resolvedTree`, also while the worktree is not trusted); no tree was
// kept at its end; the tree kept at its end is not the tree it was handed;
// the worktree is not trusted. With no such review, no tree logged as
// handed to it, or none of the four, there is no reason. The tests of
// trees and trust are the ones `covers` uses (settlement-trees.ts), so a
// reason never contradicts the state. Pure and total.
import { Array as Arr, Option } from "effect"
import type { OpId, Revision } from "../domain/ids.ts"
import {
  type NotCounted,
  ReviewEndMoved,
  ReviewEndNotKept,
  ReviewGivenOtherTree,
  WorktreeUntrusted,
} from "../domain/settlement-not-counted.ts"
import { resolvedTree } from "./session-current-tree.ts"
import { attemptOf, type LineAttempt } from "./session-line-model.ts"
import { currentLine } from "./session-line-walk.ts"
import type { OpenRunning } from "./session-running.ts"
import {
  endKeptOn,
  handedTree,
  keptEndOf,
  usableReview,
  worktreeTrusted,
} from "./settlement-trees.ts"

/**
 * Why the review that the awaiting settlement of change `changeOpId`
 * concerns does not count for it; none when there is no such review or no
 * reason (see the module comment).
 */
export const notCountedOf = (
  open: OpenRunning,
  changeOpId: OpId,
): Option.Option<NotCounted> =>
  Option.flatMap(explainedReview(open, changeOpId), (attempt) =>
    Option.flatMap(attempt.tree, (handed) =>
      reasonOf({ open, attempt, handed }),
    ),
  )

/** What each reason is tested on: the session, the review, its tree. */
interface ReviewChecked {
  readonly open: OpenRunning
  readonly attempt: LineAttempt
  readonly handed: Revision
}

/** One reason: whether it holds of a review, and its value. */
interface Reason {
  readonly holds: (checked: ReviewChecked) => boolean
  readonly of: (reviewOpId: OpId) => NotCounted
}

/**
 * The last usable review on the current line launched after change
 * `changeOpId` was logged; none when the session never logged the change.
 */
const explainedReview = (
  open: OpenRunning,
  changeOpId: OpId,
): Option.Option<LineAttempt> =>
  Option.flatMap(launchedAfter(open, changeOpId), (after) =>
    Arr.findLast(reviewsOnLine(open), (attempt) =>
      Arr.contains(after, attempt.opId),
    ),
  )

/** The attempts intended after change `changeOpId`, if it was logged. */
const launchedAfter = (
  open: OpenRunning,
  changeOpId: OpId,
): Option.Option<ReadonlyArray<OpId>> =>
  Option.map(
    Arr.findFirst(open.changes, (each) => each.change.opId === changeOpId),
    (counted) =>
      Arr.map(Arr.drop(open.line.attempts, counted.attemptsBefore), opIdOf),
  )

/** The usable reviews on the current line, oldest first. */
const reviewsOnLine = (open: OpenRunning): ReadonlyArray<LineAttempt> =>
  Arr.filter(
    Arr.getSomes(
      Arr.map(currentLine(open.line), (opId) => attemptOf(open.line, opId)),
    ),
    usableReview,
  )

/** The first reason that holds of `checked`, with its review. */
const reasonOf = (checked: ReviewChecked): Option.Option<NotCounted> =>
  Option.map(
    Arr.findFirst(reasons, (reason) => reason.holds(checked)),
    (reason) => reason.of(checked.attempt.opId),
  )

/** Whether the review was handed a tree other than the current one. */
const handedOther = (checked: ReviewChecked): boolean =>
  Option.exists(
    resolvedTree(checked.open),
    (current) => !handedTree(checked.attempt, current),
  )

/** Whether no tree was kept at the review's end. */
const endNotKept = (checked: ReviewChecked): boolean =>
  Option.isNone(keptEndOf(checked.open, checked.attempt.opId))

/** Whether the tree kept at the review's end is not the tree it was handed. */
const endMoved = (checked: ReviewChecked): boolean =>
  !endKeptOn(checked.open, checked.attempt.opId, checked.handed)

/** Whether the worktree may not be taken for the current tree. */
const untrusted = (checked: ReviewChecked): boolean =>
  !worktreeTrusted(checked.open)

/** The reasons in the order of ruling 2. */
const reasons: ReadonlyArray<Reason> = [
  {
    holds: handedOther,
    of: (reviewOpId) => new ReviewGivenOtherTree({ reviewOpId }),
  },
  {
    holds: endNotKept,
    of: (reviewOpId) => new ReviewEndNotKept({ reviewOpId }),
  },
  { holds: endMoved, of: (reviewOpId) => new ReviewEndMoved({ reviewOpId }) },
  {
    holds: untrusted,
    of: (reviewOpId) => new WorktreeUntrusted({ reviewOpId }),
  },
]

/** An attempt's operation. */
const opIdOf = (attempt: LineAttempt): OpId => attempt.opId
