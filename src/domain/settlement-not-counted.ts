// Why the review that an awaiting settlement concerns does not count for it
// (dogfood-57 ruling 2): the review was handed another tree than the
// current one, tarlatan kept no tree at its end, its end tree is not the
// tree it was handed, or the worktree may not be the current tree. Each
// reason names the review, the last usable one on the current line launched
// after the settling change was logged. Apart from settlement-events.ts so
// that module stays one event and its three states.
import { Effect, Option, Schema } from "effect"
import { OpId } from "./ids.ts"

const reviewGivenOtherTreeClass = Schema.TaggedClass<ReviewGivenOtherTree>()
/**
 * Review `reviewOpId` was handed another tree than the current one, the
 * tree the session fold resolves to (the first reason of ruling 2).
 */
export class ReviewGivenOtherTree extends reviewGivenOtherTreeClass(
  "ReviewGivenOtherTree",
  { reviewOpId: OpId },
) {}

const reviewEndNotKeptClass = Schema.TaggedClass<ReviewEndNotKept>()
/** Tarlatan kept no tree at the end of review `reviewOpId` (the second). */
export class ReviewEndNotKept extends reviewEndNotKeptClass(
  "ReviewEndNotKept",
  { reviewOpId: OpId },
) {}

const reviewEndMovedClass = Schema.TaggedClass<ReviewEndMoved>()
/**
 * The tree kept at the end of review `reviewOpId` is not the tree it was
 * handed, so the worktree changed while it ran (the third).
 */
export class ReviewEndMoved extends reviewEndMovedClass("ReviewEndMoved", {
  reviewOpId: OpId,
}) {}

const worktreeUntrustedClass = Schema.TaggedClass<WorktreeUntrusted>()
/**
 * The worktree may not be the current tree, so review `reviewOpId` counts
 * for nothing yet: an implementation or correction runs, was interrupted
 * or ended unusable, or a restore is held (the fourth).
 */
export class WorktreeUntrusted extends worktreeUntrustedClass(
  "WorktreeUntrusted",
  { reviewOpId: OpId },
) {}

/** Why a review does not count for a settlement; see the members. */
export const NotCounted = Schema.Union([
  ReviewGivenOtherTree,
  ReviewEndNotKept,
  ReviewEndMoved,
  WorktreeUntrusted,
])
/** Why a review does not count; see {@link NotCounted}. */
export type NotCounted = typeof NotCounted.Type

/**
 * The optional reason of an awaiting settlement: none by default, and no
 * key when none, so a settlement with no reason encodes as before
 * dogfood-57.
 */
export const notCountedField = Schema.OptionFromOptionalKey(NotCounted).pipe(
  Schema.withConstructorDefault(Effect.succeed(Option.none())),
)
