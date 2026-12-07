// What a review covers (client selection design, "Launch"; dogfood-23
// owner ruling 3): the whole tree, or the changes since the last review.
// A module of its own, with no import from Domain, so the `review` command
// in session.ts and the events in client-events.ts both take it without an
// import cycle; client-events.ts re-exports it.
import { Record, Schema } from "effect"

/**
 * What a review covers: `whole`, the whole tree against the base revision,
 * or `since-last`, the changes since the last usable review on the line. A
 * review recorded with no `ReviewScoped` was whole.
 */
export const ReviewScopes = {
  Whole: "whole",
  SinceLast: "since-last",
} as const

/** Schema for a review's scope, one of {@link ReviewScopes}. */
export const ReviewScope = Schema.Literals(Record.values(ReviewScopes))
/** A review's scope, one of the values of {@link ReviewScopes}. */
export type ReviewScope = typeof ReviewScope.Type
