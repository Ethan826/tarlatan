// How a check's ended outcome reads (dogfood-35 rulings 1, 2, 3 and 6),
// pure: every reader of a check's end goes through here (`checkStanding`,
// `isCompleted` and so admission, the gate and status, `await`, `next`, the
// brief and what `tl check` prints). The log is not read again for it and
// nothing is appended: `CheckEnded` still holds what `checkOutcome` gives.
import { Array as Arr, Option, Schema } from "effect"
import { Failed, TimedOut } from "../domain/check-endings.ts"
import type {
  CheckCommandRecorded,
  CheckEnded,
} from "../domain/check-events.ts"
import {
  CheckReadNotRunReasons,
  NotRunTimedOut,
  type ReadCheckOutcome,
} from "../domain/check-read-outcome.ts"
import type { OpId } from "../domain/ids.ts"
import type { CheckRecord } from "./check-record.ts"

/** The read outcome of a check one of whose commands timed out. */
const timedOutRead: ReadCheckOutcome = new NotRunTimedOut({
  reason: CheckReadNotRunReasons.TimedOut,
})

/**
 * How the check that `ended` ended reads, given its entries' records
 * `entries` (dogfood-35 rulings 1, 2 and 6): the recorded outcome, except
 * that a recorded `Failed` with any entry of the same op ending `TimedOut`
 * reads `NotRun(TimedOut)`, whatever the other entries did, since some
 * command never reached a verdict. `Passed` and every recorded `NotRun`
 * read as recorded: the recorded reason decides first. An entry of another
 * op never counts. It applies to every check in the log, those 0.3.4 ended
 * included (ruling 3).
 */
export const readOutcome = (
  ended: CheckEnded,
  entries: ReadonlyArray<CheckCommandRecorded>,
): ReadCheckOutcome =>
  Schema.is(Failed)(ended.outcome) && Arr.some(entries, timedOutOf(ended.opId))
    ? timedOutRead
    : ended.outcome

/**
 * The read outcome of `record`'s end ({@link readOutcome} over its own
 * entries), none while the log holds no `CheckEnded` for it.
 */
export const endedOutcome = (
  record: CheckRecord,
): Option.Option<ReadCheckOutcome> =>
  Option.map(record.ended, (ended) => readOutcome(ended, record.entries))

/** Whether an entry is of check `opId` and ended `TimedOut`. */
const timedOutOf =
  (opId: OpId) =>
  (entry: CheckCommandRecorded): boolean =>
    entry.opId === opId && Schema.is(TimedOut)(entry.ending)
