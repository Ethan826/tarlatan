// The changes logged since the review (shared session record design,
// section 5; dogfood-25 owner rulings 1, 2 and 7): which of the session's
// `ChangeRecorded`s follow the review the reviewed tree comes from, with
// the trees the accepted set is built from (accepted-set.ts). The fold
// keeps each change with the count of attempts intended before it, so the
// cutoff is the review's own `Intended`, read by its operation, never by
// its tree.
import { Array as Arr, HashSet, Option, Schema } from "effect"
import {
  ChangeRecorded,
  type ChangeTrees,
  type PostReviewChange,
} from "../domain/change-events.ts"
import type { OpId, Revision } from "../domain/ids.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { SessionId } from "../domain/session.ts"
import type { OpenSession } from "../domain/session-state.ts"
import { ReviewChecked } from "../domain/session-events.ts"
import type { SessionLine } from "./session-line-model.ts"
import { reviewedPointOf } from "./session-line-reviewed.ts"

/**
 * One change of the open session as the fold keeps it: the event, and how
 * many attempts the line held when it was appended. The line appends an
 * attempt at its `Intended` and never removes one, so the change follows
 * attempt `n` (counted from 0) exactly when `attemptsBefore` is above `n`.
 */
export interface CountedChange {
  readonly change: ChangeRecorded
  readonly attemptsBefore: number
}

/**
 * What a handoff's `ReviewChecked` records: the session, the review and
 * the tree it was given, the snapshot `tree`, and the session's changes
 * logged since that review.
 */
export interface ReviewCheck {
  readonly sessionId: SessionId
  readonly reviewOpId: OpId
  readonly reviewedTree: Revision
  readonly tree: Revision
  readonly postReviewChanges: ReadonlyArray<PostReviewChange>
}

/**
 * The session's fields for its changes logged since the review: each as
 * `status` and `close --finished` show it, and each with its trees, in
 * the same order (dogfood-25 owner rulings 1 and 7).
 */
export interface PostReviewFields {
  readonly postReviewChanges: ReadonlyArray<PostReviewChange>
  readonly postReviewTrees: ReadonlyArray<ChangeTrees>
}

/**
 * The open session's changes after `event`: a `ChangeRecorded` naming
 * `line`'s session is kept with the count of the line's attempts; any
 * other event, and another session's change, changes nothing.
 */
export const changesStep = (
  line: SessionLine,
  changes: ReadonlyArray<CountedChange>,
  event: ProjectEvent,
): ReadonlyArray<CountedChange> =>
  Schema.is(ChangeRecorded)(event) && event.sessionId === line.sessionId
    ? Arr.append(changes, {
        change: event,
        attemptsBefore: Arr.length(line.attempts),
      })
    : changes

/**
 * The changes logged after the `Intended` of the review the reviewed tree
 * comes from (`reviewedPointOf`), on any line, in log order; every change
 * when there is no such review, so a first review is shown the changes
 * since the open (design section 6). A change before the review is left
 * out.
 */
export const postReviewChangesOf = (
  line: SessionLine,
  changes: ReadonlyArray<CountedChange>,
): ReadonlyArray<ChangeRecorded> =>
  Arr.map(
    Option.match(reviewIndexOf(line), {
      onNone: () => changes,
      onSome: (index) => Arr.filter(changes, loggedAfter(index)),
    }),
    (counted) => counted.change,
  )

/**
 * The session's {@link PostReviewFields} from `line` and the changes the
 * fold kept: {@link postReviewChangesOf}, shown and with their trees.
 */
export const postReviewFieldsOf = (
  line: SessionLine,
  changes: ReadonlyArray<CountedChange>,
): PostReviewFields => {
  const logged = postReviewChangesOf(line, changes)
  return {
    postReviewChanges: Arr.map(logged, shownChange),
    postReviewTrees: Arr.map(logged, treesOf),
  }
}

/** A change as `status` and `close --finished` show it (ruling 6). */
export const shownChange = (change: ChangeRecorded): PostReviewChange => ({
  opId: change.opId,
  by: change.by,
  note: change.note,
  paths: change.paths,
  patchDigest: change.patchDigest,
})

/**
 * The `ChangeRecorded` of each of `session`'s `postReviewChanges`, read
 * from `events`, in log order; another session's change is never one,
 * though it reuses an operation id.
 */
export const loggedChangesOf = (
  session: OpenSession,
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<ChangeRecorded> => {
  const shown = HashSet.fromIterable(Arr.map(session.postReviewChanges, opIdOf))
  return Arr.filter(
    Arr.filter(events, Schema.is(ChangeRecorded)),
    (change) =>
      change.sessionId === session.opened.sessionId &&
      HashSet.has(shown, change.opId),
  )
}

/**
 * The `ReviewChecked` of a handoff to snapshot `tree` after review
 * `reviewOpId`, which was given `reviewedTree` (dogfood-25 owner ruling
 * 2): as before when the two are equal; otherwise with `changes`, the
 * operations of every change in `postReviewChanges`, in log order.
 */
export const reviewCheckedOf = (input: ReviewCheck): ReviewChecked =>
  new ReviewChecked({
    sessionId: input.sessionId,
    reviewOpId: input.reviewOpId,
    reviewedTree: input.reviewedTree,
    currentTree: input.tree,
    changes: checkedChanges(input),
  })

/**
 * The `changes` of a `ReviewChecked`: none on the reviewed tree, else the
 * operations of every change logged since the review.
 */
const checkedChanges = (
  input: ReviewCheck,
): Option.Option<ReadonlyArray<OpId>> =>
  input.tree === input.reviewedTree
    ? Option.none()
    : Option.some(Arr.map(input.postReviewChanges, opIdOf))

/** A change's operation. */
const opIdOf = (change: PostReviewChange): OpId => change.opId

/** A change's trees. */
const treesOf = (change: ChangeRecorded): ChangeTrees => ({
  opId: change.opId,
  from: change.from,
  to: change.to,
})

/** Whether a change was logged after the `Intended` of attempt `index`. */
const loggedAfter =
  (index: number) =>
  (counted: CountedChange): boolean =>
    counted.attemptsBefore > index

/**
 * The position among the line's attempts, in `Intended` order, of the
 * review the reviewed tree comes from; none with no such review.
 */
const reviewIndexOf = (line: SessionLine): Option.Option<number> =>
  Option.flatMap(reviewedPointOf(line), (point) =>
    Arr.findFirstIndex(line.attempts, (attempt) => attempt.opId === point.opId),
  )
