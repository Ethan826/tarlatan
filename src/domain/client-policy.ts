// Who reviews each round (client selection design, "The policy"). Slice 1
// (dogfood-23 owner ruling 1) knows only the legacy plain map, which every
// session follows until slice 2 records a policy at `session open`.
import { Schema } from "effect"
import { Client, Clients } from "./clients.ts"
import { ReviewScope, ReviewScopes } from "./review-scope.ts"

/**
 * The review half of a client policy (design, "The policy"): the client of
 * the session's first review, of a review after one that asked for
 * changes, and of the gate review, whose passing whole-tree review closes;
 * and the scope of the reviews between.
 */
export const ReviewSchedule = Schema.Struct({
  first: Client,
  between: Client,
  gate: Client,
  betweenScope: ReviewScope,
})
/** Who reviews each round; see {@link ReviewSchedule}. */
export type ReviewSchedule = typeof ReviewSchedule.Type

/**
 * The legacy plain map, `reviewer: codex` (dogfood-23 owner ruling 1):
 * first, between and gate Codex, between scope whole. Under it every
 * review is scheduled as Codex on the whole tree and every passing review
 * by that schedule is a gate review, which is what every session did
 * before client selection. Slice 2 replaces its uses with the policy a
 * session records.
 */
export const legacyPolicy: ReviewSchedule = {
  first: Clients.Codex,
  between: Clients.Codex,
  gate: Clients.Codex,
  betweenScope: ReviewScopes.Whole,
}
