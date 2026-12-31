// A logged change recorded as the fix of a finding (dogfood-56; design
// 41a, "Settlement"): the event `tl change --settles` appends, and the
// three states the session fold gives each such record. A settlement is in
// force once a usable review on the current line saw the current tree with
// the change in it; awaiting while the change is in the current change list
// and no such review stands; lapsed once the change has left that list.
// Apart from the other event modules because it is format 6's second event
// and carries its own states.
import { Schema } from "effect"
import { ChangeAuthor, ChangeNote } from "./change-events.ts"
import { OpId } from "./ids.ts"
import { SessionId } from "./session.ts"
import { nonEmptyText } from "./session-event-fields.ts"
import { notCountedField } from "./settlement-not-counted.ts"

const findingSettledClass = Schema.TaggedClass<FindingSettled>()
/**
 * `tl change --settles` recorded that change `changeOpId` of session
 * `sessionId` fixes finding `findingId` of review `reviewOpId` (dogfood-56
 * rulings 5 and 6), with the coordinator's or the owner's `evidence`, a
 * {@link ChangeNote}, and `summary`, a copy of the finding's summary, so a
 * brief can quote it without reading a handoff. Who logged it is the `by`
 * of the `ChangeRecorded` with the same `changeOpId`, appended in the same
 * batch. No release before dogfood-56 decodes it, so it needs log format
 * 6, and a release that knows only 5 refuses the log as newer. Of the
 * command rules only `review`'s reads it, through the fold (ruling 1).
 */
export class FindingSettled extends findingSettledClass("FindingSettled", {
  sessionId: SessionId,
  reviewOpId: OpId,
  findingId: nonEmptyText,
  changeOpId: OpId,
  evidence: ChangeNote,
  summary: nonEmptyText,
}) {}

const settlementInForceClass = Schema.TaggedClass<SettlementInForce>()
/**
 * The settlement is in force (dogfood-56, "Terms"): its change is in the
 * current change list, review `reviewOpId`, the first on the current line
 * that covers the change, was handed the current tree, and the current
 * tree is not the one handed to the review that raised the finding.
 */
export class SettlementInForce extends settlementInForceClass(
  "SettlementInForce",
  { reviewOpId: OpId },
) {}

const settlementAwaitingClass = Schema.TaggedClass<SettlementAwaiting>()
/**
 * The settlement awaits a review: its change is in the current change
 * list, and the settlement is not in force. Since dogfood-57 (ruling 2),
 * `notCounted` says why the last usable review on the current line
 * launched after the change does not count for it, when one does not;
 * the key is absent otherwise.
 */
export class SettlementAwaiting extends settlementAwaitingClass(
  "SettlementAwaiting",
  { notCounted: notCountedField },
) {}

const settlementLapsedClass = Schema.TaggedClass<SettlementLapsed>()
/** The settlement lapsed: its change is not in the current change list. */
export class SettlementLapsed extends settlementLapsedClass(
  "SettlementLapsed",
  {},
) {}

/** A settlement's state; see the members. */
export const SettlementState = Schema.Union([
  SettlementInForce,
  SettlementAwaiting,
  SettlementLapsed,
])
/** A settlement's state; see {@link SettlementState}. */
export type SettlementState = typeof SettlementState.Type

/**
 * One settlement of the session as the fold leaves it: the record, who
 * logged its change, whether its finding is overruled by an overrule of
 * either kind, and its state. A settlement whose change the session never
 * logged has none of these and is left out; no command writes one.
 */
export const SettlementShown = Schema.Struct({
  settled: FindingSettled,
  by: ChangeAuthor,
  overruled: Schema.Boolean,
  state: SettlementState,
})
/** One settlement as the fold leaves it; see {@link SettlementShown}. */
export type SettlementShown = typeof SettlementShown.Type

/** Whether a settlement's state is awaiting. */
export const isAwaiting = Schema.is(SettlementAwaiting)

/** Whether a settlement's state is in force. */
export const isInForce = Schema.is(SettlementInForce)
