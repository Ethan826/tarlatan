// The holder's request, its reports and how a run ended, apart from
// test-runs.ts because they are the holder protocol, not the run's limits.
import { Schema } from "effect"

/**
 * What `tl-test` sends the holder over fd 3, as one JSON line: the
 * command's argv, its directory and its whole environment (dogfood-10
 * ruling 5). None of it passes through the holder's own environment.
 */
export const HolderRequest = Schema.Struct({
  argv: Schema.NonEmptyArray(Schema.String),
  cwd: Schema.String,
  env: Schema.Record(Schema.String, Schema.String),
})
/** The holder's request; see {@link HolderRequest}. */
export type HolderRequest = typeof HolderRequest.Type
/** {@link HolderRequest} as one line of JSON. */
export const HolderRequestJson = Schema.fromJsonString(HolderRequest)

/** The holder started the command, whose pid is `pid`. */
export class CommandStarted extends Schema.TaggedClass<CommandStarted>()(
  "CommandStarted",
  {
    pid: Schema.Int,
  },
) {}

/** The command exited on its own with exit status `code`. */
export class CommandExited extends Schema.TaggedClass<CommandExited>()(
  "CommandExited",
  {
    code: Schema.Int,
  },
) {}

/** The command died by the signal named `signal`, such as `SIGTERM`. */
export class CommandSignaled extends Schema.TaggedClass<CommandSignaled>()(
  "CommandSignaled",
  {
    signal: Schema.String,
  },
) {}

/**
 * The holder could not start the command, for `reason` (dogfood-10 ruling 13).
 */
export class CommandUnstarted extends Schema.TaggedClass<CommandUnstarted>()(
  "CommandUnstarted",
  {
    reason: Schema.String,
  },
) {}

/** How the command ended: an exit status or a signal. */
export const CommandEnd = Schema.Union([CommandExited, CommandSignaled])
/** How the command ended; see {@link CommandEnd}. */
export type CommandEnd = typeof CommandEnd.Type

/**
 * One report the holder sends over fd 3: started, ended or could not start
 * (dogfood-10 ruling 5).
 */
export const HolderReport = Schema.Union([
  CommandStarted,
  CommandExited,
  CommandSignaled,
  CommandUnstarted,
])
/** One holder report; see {@link HolderReport}. */
export type HolderReport = typeof HolderReport.Type
/** {@link HolderReport} as one line of JSON. */
export const HolderReportJson = Schema.fromJsonString(HolderReport)

/**
 * The command ended while `tl-test` watched. `limitSignalFirst` is true
 * when `tl-test` sent its SIGTERM for the time limit before it learned of
 * the end (C7). `elapsedMillis` runs from the holder's start to the end.
 */
export class RunEnded extends Schema.TaggedClass<RunEnded>()("RunEnded", {
  end: CommandEnd,
  limitSignalFirst: Schema.Boolean,
  elapsedMillis: Schema.Number,
}) {}

/**
 * The time limit passed, no end reported before the group was killed.
 * `limitSignalSent`: whether the limit's SIGTERM reached the group; TIMED OUT
 * needs it, and without it the holder was gone (C7, F1).
 */
export class RunStoppedAtLimit extends Schema.TaggedClass<RunStoppedAtLimit>()(
  "RunStoppedAtLimit",
  {
    limitSignalSent: Schema.Boolean,
  },
) {}

const runStoppedForInterruptionClass =
  Schema.TaggedClass<RunStoppedForInterruption>()
/**
 * `tl-test` was interrupted by `signal` and killed the group before any end was
 * reported.
 */
export class RunStoppedForInterruption extends runStoppedForInterruptionClass(
  "RunStoppedForInterruption",
  { signal: Schema.String },
) {}

/**
 * Fd 3 closed with no end report: the holder died first, as when the
 * command kills its own group (C7, dogfood-10 ruling 7).
 */
export class RunHolderDied extends Schema.TaggedClass<RunHolderDied>()(
  "RunHolderDied",
  {},
) {}

/**
 * The holder's exit was not reported within the bound after SIGKILL or its
 * channel's close: the group may still be alive, so no normal verdict is given
 * (A1, owner's ruling R3 (a)).
 */
export class RunGroupSurvived extends Schema.TaggedClass<RunGroupSurvived>()(
  "RunGroupSurvived",
  {},
) {}

/** How a run that started came to an end. */
export const EndedRun = Schema.Union([
  RunEnded,
  RunStoppedAtLimit,
  RunStoppedForInterruption,
  RunHolderDied,
  RunGroupSurvived,
])
/** How a run came to an end; see {@link EndedRun}. */
export type EndedRun = typeof EndedRun.Type
