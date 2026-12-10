// The decisions of `tl await <opId>` on a check (dogfood-26 ruling 6),
// pure: what one listing with groups, read and decoded, means for the wait
// (the check alive waits on, gone means one more read of the log), the end
// an interrupted check reads as, and the end of an ended check with its read
// outcome (dogfood-35 ruling 4). A listing that cannot be read never
// reaches here: Program refuses it with `ProcessListingUnreadable`
// (ruling 5), as admission does, rather than counting it as a step's wait
// does. A check is alive while its launcher or its last holder's group is
// listed (check-liveness.ts), not while its launcher alone is, as a step's
// is.
import { Option } from "effect"
import {
  LauncherAlive,
  LauncherSeenGone,
  type ListingVerdict,
  WaitState,
} from "../domain/await.ts"
import { CheckNotRunReasons, NotRun } from "../domain/check-endings.ts"
import { CheckEndRead } from "../domain/check-read-outcome.ts"
import type { OpId } from "../domain/ids.ts"
import type { GroupedProcess } from "../domain/launcher.ts"
import { checkAlive } from "./check-liveness.ts"
import { endedOutcome } from "./check-read-outcome.ts"
import type { CheckRecord } from "./check-record.ts"

/**
 * What the listing `rows` mean for a wait on `record`: alive is a wait
 * state with no failures; not alive is `LauncherSeenGone`, after which the
 * log is read once more.
 */
export const checkListingVerdict = (
  record: CheckRecord,
  rows: ReadonlyArray<GroupedProcess>,
): ListingVerdict =>
  checkAlive(record, rows)
    ? new WaitState({ failures: 0, last: new LauncherAlive() })
    : new LauncherSeenGone()

/**
 * The end an interrupted check reads as (dogfood-26 ruling 5): check
 * `opId` ended `NotRun(Interrupted)`. Never appended.
 */
export const interruptedEnd = (opId: OpId): CheckEndRead =>
  new CheckEndRead({
    opId,
    outcome: new NotRun({ reason: CheckNotRunReasons.Interrupted }),
  })

/**
 * The end `await` gives for `record` once its `CheckEnded` is in the log
 * (dogfood-35 ruling 4): its op id and its read outcome, with no entries;
 * none while it has no end.
 */
export const awaitedEndOf = (
  record: CheckRecord,
): Option.Option<CheckEndRead> =>
  Option.map(
    endedOutcome(record),
    (outcome) => new CheckEndRead({ opId: record.intended.opId, outcome }),
  )
