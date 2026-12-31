// What an awaiting settlement's reason reads (dogfood-57 ruling 2), after
// "awaits a review" in the ledger's lines and after "awaiting a review" in
// the account's justification: why the last usable review after the
// settling change does not count for it. The first three name the review;
// the fourth is about the worktree, whichever review it concerns. Nothing
// when the settlement has no reason, so its text is as before dogfood-57.
import { Match, Option, String as Str } from "effect"
import type { NotCounted } from "../domain/settlement-not-counted.ts"

/** The reason after an awaiting settlement's words; nothing when none. */
export const notCountedText = (reason: Option.Option<NotCounted>): string =>
  Option.match(reason, {
    onNone: () => Str.empty,
    onSome: (given) => `: ${reasonWords(given)}`,
  })

/** What one reason reads. */
const reasonWords = (reason: NotCounted): string =>
  Match.valueTags(reason, {
    ReviewGivenOtherTree: (other) =>
      Str.ReducerConcat.combineAll([
        `review ${other.reviewOpId} was given a different tree `,
        "from the current one",
      ]),
    ReviewEndNotKept: (notKept) =>
      Str.ReducerConcat.combineAll([
        "tarlatan did not keep the tree at the end of review ",
        notKept.reviewOpId,
      ]),
    ReviewEndMoved: (moved) =>
      Str.ReducerConcat.combineAll([
        `the tree at the end of review ${moved.reviewOpId} `,
        "is not the tree it was given",
      ]),
    WorktreeUntrusted: () =>
      Str.ReducerConcat.combineAll([
        "an implementation or correction is running, was interrupted or ",
        "ended unusable, or a restore is pending",
      ]),
  })
