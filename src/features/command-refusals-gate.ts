// Why `review` or `close --finished` is refused for the schedule or the gate
// (client selection design, "Launch", "When `review` may run" and "The gate
// at close"; dogfood-23 owner rulings 4, 6 and 7).
import { Schema } from "effect"
import { ClientChoice } from "../domain/client-events.ts"
import { Client } from "../domain/clients.ts"
import { Drift } from "./command-refusals-drift.ts"

const departureNeedsReasonClass = Schema.TaggedClass<DepartureNeedsReason>()
/**
 * `review`'s `--client` or `--scope` departs from the schedule, which named
 * `scheduled`, and no `--reason` says why.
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
 * the re-review after an overrule: no review is owed, and close may run;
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

const noEditingProfileClass = Schema.TaggedClass<NoEditingProfile>()
/**
 * `implement --client` or `correct --client` named `client`, which has no
 * editing profile yet (client selection design, "Non-goals"; dogfood-24
 * owner ruling 7): only Claude implements and corrects.
 */
export class NoEditingProfile extends noEditingProfileClass(
  "NoEditingProfile",
  { client: Client },
) {}

/**
 * Whether a refusal reason keeps an armed waiver (waiver-expiry.ts):
 * `Drift`, a refusal computed by the command for which nothing is appended
 * (design section 3; dogfood-22 correction finding 3), so the owner can log
 * or undo the edit and launch with the same waiver; and the launches'
 * departure refusals, a command line written wrong for a launch that never
 * started (dogfood-23 owner ruling 21; `NoEditingProfile`, dogfood-24 owner
 * ruling 7).
 */
export const keepsArmedWaiver = Schema.is(
  Schema.Union([
    Drift,
    DepartureNeedsReason,
    NoDeparture,
    NoReviewedTree,
    NoEditingProfile,
  ]),
)
