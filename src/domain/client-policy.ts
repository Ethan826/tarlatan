// Who fills each role (client selection design, "The policy"; dogfood-24
// owner ruling 1): the implementer and the corrector, only Claude until a
// Codex editing profile exists, and who reviews each round. The default
// schedule, the plain map and the legacy map a session with no recorded
// policy keeps.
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
 * A client that can fill an editing role (implementer or corrector): only
 * Claude, since Codex has no editing profile yet (design, "Non-goals";
 * dogfood-24 owner ruling 1). A log or a configuration naming Codex in an
 * editing role does not decode.
 */
export const EditingClient = Schema.Literal(Clients.Claude)
/** A client of an editing role; see {@link EditingClient}. */
export type EditingClient = typeof EditingClient.Type

/**
 * A session's client policy (design, "The policy"): who implements, who
 * corrects, and who reviews each round on which scope.
 */
export const ClientPolicy = Schema.Struct({
  implementer: EditingClient,
  corrector: EditingClient,
  review: ReviewSchedule,
})
/** A client policy; see {@link ClientPolicy}. */
export type ClientPolicy = typeof ClientPolicy.Type

/**
 * Why Codex is refused in an editing role, in the configuration and in
 * `session open`'s flags (dogfood-24 owner ruling 3).
 */
export const noEditingProfileReason =
  "Codex has no editing profile yet; " +
  `only ${Clients.Claude} can implement or correct`

/**
 * The default policy (design G2; dogfood-24 owner ruling 1): Claude
 * implements and corrects; Codex reviews first, on the whole tree; Claude
 * reviews the rounds between, on the changes since the last review; Codex
 * is the gate.
 */
export const defaultPolicy: ClientPolicy = {
  implementer: Clients.Claude,
  corrector: Clients.Claude,
  review: {
    first: Clients.Codex,
    between: Clients.Claude,
    gate: Clients.Codex,
    betweenScope: ReviewScopes.SinceLast,
  },
}

/**
 * The legacy plain map, `reviewer: codex` (dogfood-23 owner ruling 1):
 * first, between and gate Codex, between scope whole, which is
 * {@link plainMap} of Codex. Under it every review is scheduled as Codex
 * on the whole tree and every passing review by that schedule is a gate
 * review, which is what every session did before client selection. A
 * session with no `PolicyRecorded` keeps it (dogfood-24 owner ruling 1).
 */
export const legacyPolicy: ReviewSchedule = {
  first: Clients.Codex,
  between: Clients.Codex,
  gate: Clients.Codex,
  betweenScope: ReviewScopes.Whole,
}

/**
 * The policy of a session opened before this release, with no
 * `PolicyRecorded` (dogfood-24 owner ruling 5): Claude implements and
 * corrects, and the reviews follow {@link legacyPolicy}.
 */
export const legacySessionPolicy: ClientPolicy = {
  implementer: Clients.Claude,
  corrector: Clients.Claude,
  review: legacyPolicy,
}

/**
 * The plain map `reviewer: client` (design, "The policy"; dogfood-24 owner
 * ruling 1): first, between and gate `client`, between scope whole, so
 * every review is a gate review and any passing one closes (design G3).
 */
export const plainMap = (client: Client): ReviewSchedule => ({
  first: client,
  between: client,
  gate: client,
  betweenScope: ReviewScopes.Whole,
})
