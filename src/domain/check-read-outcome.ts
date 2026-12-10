// How a check's outcome reads, beside how the log records it (dogfood-35
// ruling 1): the recorded outcome, or `NotRun(TimedOut)` for a check one of
// whose commands passed its limit. `TimedOut` is only ever read, never
// appended, as `Interrupted` is; unlike `Interrupted` it is not in the
// log's vocabulary, so `CheckEnded` refuses it and the log is byte for byte
// what 0.3.4 appends. Apart from check-endings.ts, whose `CheckOutcome` the
// log's `CheckEnded` holds.
import { Record, Schema } from "effect"
import { Failed, NotRun, Passed } from "./check-endings.ts"
import { OpId } from "./ids.ts"

/**
 * Why a check reads as not run though the log records another outcome
 * (dogfood-35 ruling 1): a command timed out, so some command never reached
 * a verdict. Only ever read, never appended. Left out of the closed-name
 * lint list, as `CheckNotRunReasons` is.
 */
export const CheckReadNotRunReasons = {
  TimedOut: "TimedOut",
} as const

/** A read-only reason; see {@link CheckReadNotRunReasons}. */
export const CheckReadNotRunReason = Schema.Literals(
  Record.values(CheckReadNotRunReasons),
)

const notRunTimedOutClass = Schema.TaggedClass<NotRunTimedOut>("NotRunTimedOut")
/**
 * A check one of whose commands timed out, as it reads (dogfood-35 rulings
 * 1 and 2): `NotRun` for `reason` `TimedOut`, encoded as
 * `{_tag: "NotRun", reason: "TimedOut"}`. Not a completed check: it
 * satisfies no gate, refuses no `tl check` and stands in no brief.
 */
export class NotRunTimedOut extends notRunTimedOutClass("NotRun", {
  reason: CheckReadNotRunReason,
}) {}

/**
 * How a check's outcome reads (dogfood-35 ruling 1): the recorded outcome
 * or `NotRun(TimedOut)`. Used only by what is printed; the log holds
 * `CheckOutcome` (check-endings.ts).
 */
export const ReadCheckOutcome = Schema.Union([
  Passed,
  Failed,
  NotRun,
  NotRunTimedOut,
])
/** How a check's outcome reads; see {@link ReadCheckOutcome}. */
export type ReadCheckOutcome = typeof ReadCheckOutcome.Type

const checkEndReadClass = Schema.TaggedClass<CheckEndRead>("CheckEndRead")
/**
 * What `tl await <checkOpId>` prints of a check's end (dogfood-26 ruling 6;
 * dogfood-35 ruling 4): 0.3.4's shape, `{_tag: "CheckEnded", opId,
 * outcome}`, with no entries, and `outcome` the read outcome. Never
 * appended.
 */
export class CheckEndRead extends checkEndReadClass("CheckEnded", {
  opId: OpId,
  outcome: ReadCheckOutcome,
}) {}
