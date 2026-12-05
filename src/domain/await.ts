// What `tl await` decides with and fails with (dogfood-21 owner rulings 6
// and 7; coordinator plumbing design, section 2): its poll interval and
// the count of consecutive failed listings it bears, the three readings of
// the launcher a timeout reports, where a wait stands between rounds and
// what a listing means for it, and its typed failures, each printed on
// stderr with exit 1.
import { Schema } from "effect"
import { OpId } from "./ids.ts"

/** How long `await` sleeps between two rounds, in milliseconds: 2,000. */
export const awaitPollMillis = 2_000

/**
 * How many listings in a row may fail, to read or to decode, before `await`
 * ends with {@link AwaitLivenessUnavailable}: 5. A successful listing
 * resets the count (design, adversarial review finding 2).
 */
export const awaitPsFailureLimit = 5

/**
 * The longest `--timeout`, in seconds: 604,800, seven days (dogfood-21
 * owner ruling 5).
 */
export const maxAwaitTimeoutSeconds = 604_800

/** The last listing showed the launcher alive. */
export class LauncherAlive extends Schema.TaggedClass<LauncherAlive>()(
  "LauncherAlive",
  {},
) {}

/** The last listing failed, so the launcher's liveness is not known. */
export class LivenessUnknown extends Schema.TaggedClass<LivenessUnknown>()(
  "LivenessUnknown",
  {},
) {}

const launcherUncheckedClass = Schema.TaggedClass<LauncherUnchecked>()
/**
 * The operation has no launcher start recorded and `--timeout` was given,
 * so `await` took no listing (ruling 7).
 */
export class LauncherUnchecked extends launcherUncheckedClass(
  "LauncherUnchecked",
  {},
) {}

/** What `await` last knew of the launcher when its timeout passed. */
export const LauncherReading = Schema.Union([
  LauncherAlive,
  LivenessUnknown,
  LauncherUnchecked,
])
/** The launcher as last read; see {@link LauncherReading}. */
export type LauncherReading = typeof LauncherReading.Type

/**
 * Where a wait stands between rounds: the listings that failed in a row
 * and what it last knew of the launcher.
 */
export class WaitState extends Schema.TaggedClass<WaitState>()("WaitState", {
  failures: Schema.Int,
  last: LauncherReading,
}) {}

const launcherSeenGoneClass = Schema.TaggedClass<LauncherSeenGone>()
/**
 * The listing did not show the launcher alive: not listed, its start
 * outside the slack, or a zombie; the log is read once more.
 */
export class LauncherSeenGone extends launcherSeenGoneClass(
  "LauncherSeenGone",
  {},
) {}

/** What a successful or tolerated listing means for the wait. */
export const ListingVerdict = Schema.Union([WaitState, LauncherSeenGone])
/** A listing's verdict; see {@link ListingVerdict}. */
export type ListingVerdict = typeof ListingVerdict.Type

const awaitStateMissingClass = Schema.TaggedError<AwaitStateMissing>()
/**
 * The configured state directory `stateDir` holds no project log, so the
 * configuration names nothing `await` could wait on; nothing is created.
 */
export class AwaitStateMissing extends awaitStateMissingClass(
  "AwaitStateMissing",
  { stateDir: Schema.String },
) {}

/**
 * `opId` is not the op id of any `Intended` or `TaskReviewIntended` in the
 * log.
 */
export class AwaitOpNotFound extends Schema.TaggedError<AwaitOpNotFound>()(
  "AwaitOpNotFound",
  { opId: OpId },
) {}

const awaitEndedByOwnerClass = Schema.TaggedError<AwaitEndedByOwner>()
/** The owner recorded step `opId`'s end with `step-ended`. */
export class AwaitEndedByOwner extends awaitEndedByOwnerClass(
  "AwaitEndedByOwner",
  { opId: OpId },
) {}

const awaitLauncherUnknownClass = Schema.TaggedError<AwaitLauncherUnknown>()
/**
 * Operation `opId` has no `LauncherRecorded`, or one without `startedAt`,
 * and no `--timeout` was given, so `await` could wait on it forever.
 */
export class AwaitLauncherUnknown extends awaitLauncherUnknownClass(
  "AwaitLauncherUnknown",
  { opId: OpId },
) {}

const awaitNothingRunningClass = Schema.TaggedError<AwaitNothingRunning>()
/**
 * With no op id given, no incomplete operation has a launcher seen alive.
 */
export class AwaitNothingRunning extends awaitNothingRunningClass(
  "AwaitNothingRunning",
  {},
) {}

/**
 * With no op id given, several incomplete operations have a launcher seen
 * alive; `opIds` in log order.
 */
export class AwaitAmbiguous extends Schema.TaggedError<AwaitAmbiguous>()(
  "AwaitAmbiguous",
  { opIds: Schema.Array(OpId) },
) {}

const awaitLivenessUnavailableClass =
  Schema.TaggedError<AwaitLivenessUnavailable>()
/**
 * The process listing could not be read or decoded: once while choosing an
 * operation, or {@link awaitPsFailureLimit} times in a row while waiting;
 * `reason` is the last failure's.
 */
export class AwaitLivenessUnavailable extends awaitLivenessUnavailableClass(
  "AwaitLivenessUnavailable",
  { reason: Schema.String },
) {}

const awaitLauncherGoneClass = Schema.TaggedError<AwaitLauncherGone>()
/**
 * The launcher of `opId` is gone and the log read after it was seen gone
 * holds no end: the operation can no longer end on its own. `next` lists
 * the commands that settle it.
 */
export class AwaitLauncherGone extends awaitLauncherGoneClass(
  "AwaitLauncherGone",
  { opId: OpId, next: Schema.Array(Schema.String) },
) {}

/**
 * `timeoutSeconds` passed with operation `opId` not ended; `launcher` is
 * what `await` last knew of its launcher.
 */
export class AwaitTimedOut extends Schema.TaggedError<AwaitTimedOut>()(
  "AwaitTimedOut",
  {
    opId: OpId,
    timeoutSeconds: Schema.Int,
    launcher: LauncherReading,
  },
) {}
