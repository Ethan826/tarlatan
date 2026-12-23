// Why a command is refused for the session's current tree (shared session
// record design, sections 1 to 3; dogfood-22 owner ruling 5): the worktree
// differs from it, it was never kept, or a change would log nothing. Apart
// from command-refusals.ts, which joins them to `Refusal`.
import { Schema, String } from "effect"
import { PathChange } from "../domain/change-events.ts"
import { Revision } from "../domain/ids.ts"

/**
 * The most differing paths a {@link Drift} lists (design section 3); the
 * count of the rest is its `pathsBeyond`.
 */
export const driftPathsShown = 50

/**
 * What {@link Drift} tells the owner to do (dogfood-22 owner ruling 14):
 * log the edit, or put it back by hand.
 */
export const driftNext = String.ReducerConcat.combineAll([
  "log the edit with `tl change --by owner|coordinator --note <reason>`, ",
  "or put the edit back by hand",
])

/**
 * What {@link CurrentTreeUnknown} tells the owner to do (design section 1):
 * back up to a kept tree, or abandon the session.
 */
export const currentTreeUnknownNext = String.ReducerConcat.combineAll([
  "back up to a kept tree with `tl back-up`, or close the session with ",
  "`tl session close --abandoned`",
])

const driftClass = Schema.TaggedClass<Drift>()

/**
 * The worktree's snapshot `found` differs from the session's current tree
 * `current` (design section 3): an edit made between steps and not logged.
 * `paths` are the first {@link driftPathsShown} differing paths in git's
 * order and `pathsBeyond` the count of the rest; `next` names both
 * remedies. Nothing is appended for it.
 */
export class Drift extends driftClass("Drift", {
  current: Revision,
  found: Revision,
  paths: Schema.Array(PathChange),
  pathsBeyond: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  next: Schema.String,
}) {}

const currentTreeUnknownClass = Schema.TaggedClass<CurrentTreeUnknown>()

/**
 * The tree that would be current was never kept (a session opened with no
 * `KeptAtOpen`, or a usable attempt whose end snapshot failed), so no edit
 * can be judged against it (design section 1, adversarial review finding
 * 8). `next` names `tl back-up` and `tl session close --abandoned`.
 */
export class CurrentTreeUnknown extends currentTreeUnknownClass(
  "CurrentTreeUnknown",
  { next: Schema.String },
) {}

const nothingChangedClass = Schema.TaggedClass<NothingChanged>()

/**
 * `tl change` found the worktree's snapshot `tree` equal to the current
 * tree: there is no edit to log (design section 2).
 */
export class NothingChanged extends nothingChangedClass("NothingChanged", {
  tree: Revision,
}) {}
