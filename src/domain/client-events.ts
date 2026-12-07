// The events of client selection (client selection design, "Session",
// "Launch" and "The gate at close"; dogfood-23 owner ruling 3, dogfood-24
// owner ruling 2): the policy a session records at open, a launch that
// departs from the schedule and why, the scope every review covers, and a
// finished close that waived the gate review. Each needs log format 5,
// which no earlier build decodes.
import { Option, Schema } from "effect"
import { ChangeNote } from "./change-events.ts"
import { ClientPolicy } from "./client-policy.ts"
import { Client } from "./clients.ts"
import { PolicySourceMap } from "./policy-sources.ts"
import { OpId, Revision } from "./ids.ts"
import { ReviewScope, ReviewScopes } from "./review-scope.ts"
import { SessionId } from "./session.ts"

/** A review's scope; see review-scope.ts. */
export { ReviewScope, ReviewScopes } from "./review-scope.ts"

/**
 * A launch's client and, for a review, its scope: as the schedule names it
 * or as the owner chose it. `scope` is absent for the other roles.
 */
export const ClientChoice = Schema.Struct({
  client: Client,
  scope: Schema.OptionFromOptionalKey(ReviewScope),
})
/** A launch's client and scope; see {@link ClientChoice}. */
export type ClientChoice = typeof ClientChoice.Type

/**
 * Attempt `opId` of session `sessionId` departs from the schedule (design,
 * "Launch"): the schedule named `scheduled`, the owner's flags chose
 * `chosen`, and `reason` says why, a {@link ChangeNote}. The first event of
 * the attempt's batch I, before `SnapshotTaken`, so nothing comes between
 * the review's `HandoffApproved` and its `Intended` (dogfood-23 owner
 * ruling 17). A launch that follows the schedule records none, so a reason
 * in the log always marks a departure. Needs log format 5.
 */
export class ClientChosen extends Schema.TaggedClass<ClientChosen>()(
  "ClientChosen",
  {
    sessionId: SessionId,
    opId: OpId,
    scheduled: ClientChoice,
    chosen: ClientChoice,
    reason: ChangeNote,
  },
) {}

/** The fields of {@link ReviewScoped}, before their cross-field rule. */
const reviewScopedStruct = Schema.Struct({
  sessionId: SessionId,
  opId: OpId,
  scope: ReviewScope,
  sinceTree: Schema.OptionFromOptionalKey(Revision),
})

/** A review scope's fields as decoded. */
type ScopeFields = typeof reviewScopedStruct.Type

/** Whether the scope is `since-last`. */
const isSinceLast = (fields: ScopeFields): boolean =>
  fields.scope === ReviewScopes.SinceLast

/**
 * Whether a scope and its since tree agree: a tree exactly for
 * `since-last`.
 */
const sinceTreeAgrees = (fields: ScopeFields): boolean =>
  Option.isSome(fields.sinceTree) === isSinceLast(fields)

/** The cross-field rule of {@link ReviewScoped}. */
const sinceTreeRule = Schema.makeFilter(sinceTreeAgrees, {
  expected: "a since tree exactly when the scope is since-last",
})

/** The fields of {@link ReviewScoped}, with their one cross-field rule. */
const reviewScopedFields = reviewScopedStruct.check(sinceTreeRule)

/**
 * Review `opId` of session `sessionId` covers `scope` (design, "Launch"):
 * the whole tree, or the changes since the last reviewed tree `sinceTree`,
 * present exactly when the scope is `since-last` (decoding refuses any
 * other pair). In every review's batch I, right after its `Intended`, so
 * whether a review is a gate review is a lookup, never a replay of the
 * schedule. A review with none was whole. Needs log format 5.
 */
export class ReviewScoped extends Schema.TaggedClass<ReviewScoped>()(
  "ReviewScoped",
  reviewScopedFields,
) {}

/**
 * `session open` recorded session `sessionId`'s client policy (design,
 * "Session"; dogfood-24 owner ruling 2): `policy`, resolved from the
 * configuration's `clients` key and `session open`'s flags over the
 * default, and `sources`, where each of its six settings came from. In the
 * open batch right after `SessionOpened`, so the log alone decides who
 * reviews next and whether the gate is owed, and editing the configuration
 * under an open session changes nothing (design G4). A session with none
 * keeps the legacy plain map. Needs log format 5.
 */
export class PolicyRecorded extends Schema.TaggedClass<PolicyRecorded>()(
  "PolicyRecorded",
  { sessionId: SessionId, policy: ClientPolicy, sources: PolicySourceMap },
) {}

/**
 * `session close --finished --without-gate` closed session `sessionId` with
 * no gate review standing (design, "The gate at close"); `note`, a
 * {@link ChangeNote}, says why and is also the `SessionClosed` note. In the
 * close batch, before `SessionClosed`. Needs log format 5.
 */
export class GateWaived extends Schema.TaggedClass<GateWaived>()("GateWaived", {
  sessionId: SessionId,
  note: ChangeNote,
}) {}
