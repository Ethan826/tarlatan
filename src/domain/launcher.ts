// The process that runs a launch (dogfood-21; coordinator plumbing design,
// section 2): `LauncherRecorded`, the `tl` process's pid and its start in
// UTC epoch seconds, appended with the operation's intent so `tl await` can
// tell whether the process that appends the operation's end still runs.
// Also the zones a process listing renders start times in, a listed process
// with its start as epoch seconds, and the slack two readings of one start
// may differ by. `LauncherRecorded` needs log format 4. Re-exported by
// events.ts.
import { Schema } from "effect"
import { OpId } from "./ids.ts"
import { type ProcessGroupId, ProcessId, ProcessState } from "./process.ts"

/**
 * How far apart, in whole seconds, two readings of one process's start may
 * be and still name the same process: 2, inclusive, in either direction.
 * procps on Linux derives `lstart` from the boot time, which moves when the
 * clock is stepped (design section 2; dogfood-21 owner ruling 2).
 */
export const startTimeSlackSeconds = 2

/**
 * A moment in whole seconds since the Unix epoch, UTC: an integer, which
 * may be negative for a moment before 1970.
 */
export const EpochSeconds = Schema.Int
/** Whole epoch seconds; see {@link EpochSeconds}. */
export type EpochSeconds = typeof EpochSeconds.Type

const launcherRecordedClass = Schema.TaggedClass<LauncherRecorded>()
/**
 * Operation `opId` is run by the `tl` process `pid`, which started at
 * `startedAt` (dogfood-21 owner ruling 3). `startedAt` is absent when the
 * one UTC listing taken before the intent's append failed, did not decode,
 * did not list `pid`, or listed a start that does not decode. Appended in
 * batch I after `Intended` and the events that follow it (a review's
 * `ReviewScoped`, dogfood-23 owner ruling 17), or right after
 * `TaskReviewIntended` in its append (ruling 4). Needs log format 4.
 */
export class LauncherRecorded extends launcherRecordedClass(
  "LauncherRecorded",
  {
    opId: OpId,
    pid: ProcessId,
    startedAt: Schema.OptionFromOptionalKey(EpochSeconds),
  },
) {}

/**
 * A listing whose start times are in the machine's local zone, as
 * `status`'s process evidence and a client leader's start reading read
 * them (dogfood-21 owner ruling 1).
 */
export class LocalZone extends Schema.TaggedClass<LocalZone>()(
  "LocalZone",
  {},
) {}

/**
 * A listing whose start times are in UTC, which only the launcher record
 * and `tl await` read (dogfood-21 owner ruling 1).
 */
export class UtcZone extends Schema.TaggedClass<UtcZone>()("UtcZone", {}) {}

/** The zone a process listing renders start times in. */
export const ListingZone = Schema.Union([LocalZone, UtcZone])
/** A listing's zone; see {@link ListingZone}. */
export type ListingZone = typeof ListingZone.Type

/**
 * One process of a UTC listing as `await` compares it with the recorded
 * launcher: its pid, its state text and its start in epoch seconds.
 */
export interface TimedProcess {
  readonly pid: ProcessId
  readonly state: ProcessState
  readonly startedAt: EpochSeconds
}

/**
 * One process of a UTC listing with its process group, as a check's
 * liveness reads it (dogfood-26 ruling 5): a process in the group a check
 * command's holder led keeps the check running after its `tl` died.
 */
export interface GroupedProcess extends TimedProcess {
  readonly pgid: ProcessGroupId
}

/**
 * A launcher whose start was recorded: the pid and the start in epoch
 * seconds of a `LauncherRecorded` holding `startedAt`.
 */
export interface RecordedLauncher {
  readonly pid: ProcessId
  readonly startedAt: EpochSeconds
}
