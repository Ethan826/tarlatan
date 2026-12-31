// What the schedule owes next (client selection design, "The next-review
// rule"; dogfood-24 owner ruling 5): a review by a client on a scope, or no
// review. Features decides it from the session's recorded policy and its
// current line; the open session carries it so `status` shows it.
import { Schema } from "effect"
import { Client } from "./clients.ts"
import { ReviewScope } from "./review-scope.ts"

/**
 * The schedule owes a review by `client` on `scope`; `gateOwed` when it is
 * the gate review owed after a passing review with no gate review standing
 * (the design's rule 4).
 */
export class ReviewDue extends Schema.TaggedClass<ReviewDue>()("ReviewDue", {
  client: Client,
  scope: ReviewScope,
  gateOwed: Schema.Boolean,
}) {}

/**
 * The last usable review passes and a gate review stands (the design's
 * rule 3): no review is owed, and close may run. A re-review after an
 * overrule may still run, scheduled as the gate client on the whole tree.
 * A settlement alone never lets one run here: it lets `review` run again
 * only after a review that asked for changes and does not pass (dogfood-56
 * ruling 1), when the schedule owes a review (`ReviewDue`; dogfood-57
 * ruling 3).
 */
export class NoReviewOwed extends Schema.TaggedClass<NoReviewOwed>()(
  "NoReviewOwed",
  {},
) {}

/** What the schedule owes next; see the members. */
export const NextReview = Schema.Union([ReviewDue, NoReviewOwed])
/** What the schedule owes next; see {@link NextReview}. */
export type NextReview = typeof NextReview.Type
