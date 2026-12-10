// Whether a check with no end still runs (shared session record design,
// section 4, C8; dogfood-26 ruling 5), from one UTC listing with groups:
// `tl await`'s launcher rule extended to the group of the check's last
// started holder. The lock alone shows nothing, since it is released when
// `tl` dies, and neither does the launcher alone, since the holder's group
// can outlive a SIGKILL of `tl`. Admission, `status` and `await` all read
// a check's standing here, and `status` and `await` judge here whether a
// listing was read against a stale holder.
import { Array as Arr, Data, Option, String } from "effect"
import type { CheckCommandStarted } from "../domain/check-events.ts"
import type { ReadCheckOutcome } from "../domain/check-read-outcome.ts"
import {
  type GroupedProcess,
  type LauncherRecorded,
  startTimeSlackSeconds,
} from "../domain/launcher.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import { launcherWithStart } from "./await-operation.ts"
import { endedOutcome } from "./check-read-outcome.ts"
import { type CheckRecord, checkNamed } from "./check-record.ts"
import { launcherAlive } from "./launcher-liveness.ts"

/**
 * The check's `CheckEnded` is in the log, and it reads `outcome`: the
 * recorded outcome, or `NotRun(TimedOut)` (check-read-outcome.ts).
 */
export class CheckEndedWith extends Data.TaggedClass("CheckEndedWith")<{
  readonly outcome: ReadCheckOutcome
}> {}

/** The check has no end, and its launcher or holder group is listed. */
export class CheckRunning extends Data.TaggedClass("CheckRunning") {}

/**
 * The check has no end, and neither its launcher nor its holder group is
 * listed: it reads as `NotRun(Interrupted)` and blocks nothing.
 */
export class CheckInterrupted extends Data.TaggedClass("CheckInterrupted") {}

/** How a check stands; see the members. */
export type CheckStanding = CheckEndedWith | CheckRunning | CheckInterrupted

/** The first letter of a zombie's state in the `STAT` column. */
const zombieStatePrefix = "Z"

/**
 * How `record` stands given the listing `rows`: ended, with its read
 * outcome (dogfood-35 ruling 1), when its `CheckEnded` is in the log, else
 * running while {@link checkAlive} says so, else interrupted.
 */
export const checkStanding = (
  record: CheckRecord,
  rows: ReadonlyArray<GroupedProcess>,
): CheckStanding =>
  Option.match(endedOutcome(record), {
    onSome: (outcome) => new CheckEndedWith({ outcome }),
    onNone: () =>
      checkAlive(record, rows) ? new CheckRunning() : new CheckInterrupted(),
  })

/**
 * Whether `rows` show the check alive (dogfood-26 ruling 5): its launcher
 * listed by `tl await`'s rule (its pid, its start within the slack, not a
 * zombie; with no start recorded, its pid not a zombie), or any process
 * not a zombie whose group is the last started holder's pid and whose
 * start is not before the holder's, within the slack (with no start
 * recorded for the holder, any such process).
 */
export const checkAlive = (
  record: CheckRecord,
  rows: ReadonlyArray<GroupedProcess>,
): boolean =>
  launcherListed(record.launcher, rows) || groupListed(record.started, rows)

/**
 * Whether `reread`, the log's record of a check read after a listing,
 * names a holder other than the last one `judged` had: the listing was
 * then judged against a stale holder (correction F1 of review
 * mxe4ebka-qkut4m). `tl await` takes another round when it is so, and so
 * does `status` (correction F2 of review mxene088-rc78xu).
 */
export const holderStartedSince =
  (judged: CheckRecord) =>
  (reread: CheckRecord): boolean =>
    Option.exists(
      reread.started,
      (started) => !Option.contains(startedIndex(judged), started.index),
    )

/**
 * Whether the listing `rows`, judged against the checks `judged` of one
 * read of the log, must be judged again against `rereadEvents`, the log
 * read after the listing (correction F2 of review mxene088-rc78xu): some
 * check with no end that `rows` show gone has, in the reread, its end or a
 * holder started since ({@link holderStartedSince}). Otherwise every check
 * read as interrupted is interrupted: a holder appended after the listing
 * is appended by a launcher the listing showed alive.
 */
export const judgedStale = (
  judged: ReadonlyArray<CheckRecord>,
  rows: ReadonlyArray<GroupedProcess>,
  rereadEvents: ReadonlyArray<ProjectEvent>,
): boolean => Arr.some(judged, goneButMoved(rows, rereadEvents))

/**
 * Whether `record` has no end, `rows` show it gone, and the reread shows
 * it moved on: ended, or a holder started since.
 */
const goneButMoved =
  (
    rows: ReadonlyArray<GroupedProcess>,
    rereadEvents: ReadonlyArray<ProjectEvent>,
  ) =>
  (record: CheckRecord): boolean =>
    unended(record) &&
    !checkAlive(record, rows) &&
    Option.exists(
      checkNamed(rereadEvents, record.intended.opId),
      (reread) => !unended(reread) || holderStartedSince(record)(reread),
    )

/** The entry index of a check's last started holder, if any. */
const startedIndex = (record: CheckRecord): Option.Option<number> =>
  Option.map(record.started, (started) => started.index)

/** Whether a check with no end needs a listing to be judged. */
export const unended = (record: CheckRecord): boolean =>
  Option.isNone(record.ended)

/** Whether the launcher of the record is listed alive. */
const launcherListed = (
  launcher: Option.Option<LauncherRecorded>,
  rows: ReadonlyArray<GroupedProcess>,
): boolean =>
  Option.exists(launcher, (recorded) =>
    Option.match(launcherWithStart(recorded), {
      onSome: (withStart) => launcherAlive(withStart, rows),
      onNone: () => Arr.some(rows, livePid(recorded.pid)),
    }),
  )

/** Whether a process of the last started holder's group is listed alive. */
const groupListed = (
  started: Option.Option<CheckCommandStarted>,
  rows: ReadonlyArray<GroupedProcess>,
): boolean =>
  Option.exists(started, (holder) => Arr.some(rows, inHolderGroup(holder)))

/** Whether one row is process `pid` and not a zombie. */
const livePid =
  (pid: number) =>
  (row: GroupedProcess): boolean =>
    row.pid === pid && !isZombie(row)

/**
 * Whether one row is in the holder's group, not a zombie, and started no
 * earlier than the holder, within the slack.
 */
const inHolderGroup =
  (holder: CheckCommandStarted) =>
  (row: GroupedProcess): boolean =>
    row.pgid === holder.holderPid &&
    !isZombie(row) &&
    Option.match(holder.holderStart, {
      onNone: () => true,
      onSome: (start) => row.startedAt >= start - startTimeSlackSeconds,
    })

/** Whether a row's state is a zombie's. */
const isZombie = (row: GroupedProcess): boolean =>
  String.startsWith(zombieStatePrefix)(row.state)
