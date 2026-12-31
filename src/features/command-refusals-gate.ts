// Why `review` or `close --finished` is refused for the schedule or the gate
// (client selection design, "Launch", "When `review` may run" and "The gate
// at close"; dogfood-23 owner rulings 4, 6 and 7).
import { Schema } from "effect"
import { ClientChoice } from "../domain/client-events.ts"
import { Client } from "../domain/clients.ts"
import { CheckRequired } from "./command-refusals-check.ts"
import { Drift } from "./command-refusals-drift.ts"

const departureNeedsReasonClass = Schema.TaggedClass<DepartureNeedsReason>()
/**
 * `review`'s `--client` or `--scope`, or `implement`'s or `correct`'s
 * `--client`, departs from the schedule, which named `scheduled` (an
 * editor with no scope), and no `--reason` that is a change note says why.
 */
export class DepartureNeedsReason extends departureNeedsReasonClass(
  "DepartureNeedsReason",
  { scheduled: ClientChoice },
) {}

/**
 * `review`, `implement` or `correct` was given `--reason` and departs from
 * nothing, so the log would hold a reason with no departure.
 */
export class NoDeparture extends Schema.TaggedClass<NoDeparture>()(
  "NoDeparture",
  {},
) {}

/**
 * `review --scope since-last` with no usable review on the session's
 * current line: there is no reviewed tree to diff against.
 */
export class NoReviewedTree extends Schema.TaggedClass<NoReviewedTree>()(
  "NoReviewedTree",
  {},
) {}

/**
 * What {@link NoReviewOwed} tells the owner to do (client selection design,
 * "When `review` may run": the refusal names close).
 */
export const noReviewOwedNext =
  "close the session with `tl session close --finished --attest`"

/**
 * `review` when the session awaits close and a gate review stands, outside
 * the re-review after an overrule: no review is owed, and close may run. A
 * settlement alone never lets `review` run here, since it does so only
 * after a review that asked for changes and does not pass (dogfood-56
 * ruling 1; dogfood-57 ruling 3);
 * `next` names `tl session close --finished` (review finding F2).
 */
export class NoReviewOwed extends Schema.TaggedClass<NoReviewOwed>()(
  "NoReviewOwed",
  { next: Schema.String },
) {}

/**
 * `close --finished` with no gate review standing: the gate client `gate`
 * owes a passing whole-tree review, or the owner waives it with
 * `--without-gate --note`.
 */
export class GateReviewOwed extends Schema.TaggedClass<GateReviewOwed>()(
  "GateReviewOwed",
  { gate: Client },
) {}

/**
 * `close --finished --without-gate` while a gate review stands: the waiver
 * would waive nothing.
 */
export class NoGateOwed extends Schema.TaggedClass<NoGateOwed>()(
  "NoGateOwed",
  {},
) {}

/**
 * Whether a refusal reason keeps an armed waiver (waiver-expiry.ts):
 * `Drift`, a refusal computed by the command for which nothing is appended
 * (design section 3; dogfood-22 correction finding 3), so the owner can log
 * or undo the edit and launch with the same waiver; and the launches'
 * departure refusals, a command line written wrong for a launch that never
 * started (dogfood-23 owner ruling 21), `implement`'s and `correct`'s
 * among them (dogfood-24 owner ruling 7; Codex editing design); and
 * `CheckRequired`, so the review after `tl check` launches with the same
 * waiver (dogfood-27 ruling 2).
 */
export const keepsArmedWaiver = Schema.is(
  Schema.Union([
    Drift,
    DepartureNeedsReason,
    NoDeparture,
    NoReviewedTree,
    CheckRequired,
  ]),
)
