// What `tl check` runs and how each of its commands and the whole check
// end (shared session record design, section 4; dogfood-26 rulings 1, 2
// and 4): the configured setup and commands as a check records them, each
// command's ending and the check's outcome. Apart from check-events.ts,
// which holds the events that carry them.
import { type Array as Arr, type Option, Record, Schema } from "effect"

/** A configured check command's argv: at least one word, program first. */
export const CheckArgv = Schema.NonEmptyArray(Schema.String)
/** A check command's argv; see {@link CheckArgv}. */
export type CheckArgv = typeof CheckArgv.Type

/** A configured time limit in whole seconds: a positive integer. */
export const CheckTimeout = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))

/**
 * The name of the setup entry in a check's records (dogfood-26 ruling 1):
 * reserved, so no configured command may take it.
 */
export const setupEntryName = "setup"

/**
 * The configuration's `checks.setup` as a check records it: its argv and
 * its time limit in seconds.
 */
export const CheckSetup = Schema.Struct({
  argv: CheckArgv,
  timeoutSeconds: CheckTimeout,
})
/** A check's setup; see {@link CheckSetup}. */
export type CheckSetup = typeof CheckSetup.Type

/**
 * One configured check command as a check records it: its name, argv,
 * time limit in seconds and whether a failure skips the rest
 * (`stopOnFailure`, false when the configuration leaves it out).
 */
export const ConfiguredCheck = Schema.Struct({
  name: Schema.String.check(Schema.isNonEmpty()),
  argv: CheckArgv,
  timeoutSeconds: CheckTimeout,
  stopOnFailure: Schema.Boolean,
})
/** One configured check command; see {@link ConfiguredCheck}. */
export type ConfiguredCheck = typeof ConfiguredCheck.Type

/**
 * The configuration's `checks` block, decoded (dogfood-26 ruling 1): the
 * setup, if any, and at least one command, in the file's order.
 */
export interface ChecksSetting {
  readonly setup: Option.Option<CheckSetup>
  readonly commands: Arr.NonEmptyReadonlyArray<ConfiguredCheck>
}

/** The command exited on its own with exit status `code`. */
export class Exited extends Schema.TaggedClass<Exited>()("Exited", {
  code: Schema.Int,
}) {}

/**
 * The command's time limit passed (dogfood-26 ruling 4, amended by owner
 * ruling R1): it was still running at its limit, or the holder reported
 * its end after the limit's SIGTERM was sent, whatever that end was, as
 * `tl-test` reads it. When the check is otherwise one the log records
 * `Failed`, as 0.3.4 did, it reads `NotRun(TimedOut)`, whatever the other
 * commands did, and so is not a completed check; a check recorded `NotRun`,
 * such as `CommandLost` after a later command was lost, keeps that reason
 * (dogfood-35 rulings 1, 2 and 6, check-read-outcome.ts).
 */
export class TimedOut extends Schema.TaggedClass<TimedOut>()("TimedOut", {}) {}

/** The command died by the signal named `signal`, such as `SIGKILL`. */
export class Signaled extends Schema.TaggedClass<Signaled>()("Signaled", {
  signal: Schema.String,
}) {}

/** The command could not start, for `reason`; nothing of it ran. */
export class NotStarted extends Schema.TaggedClass<NotStarted>()("NotStarted", {
  reason: Schema.String,
}) {}

/**
 * The command was not run: an earlier entry was lost, failed with
 * `stopOnFailure` or was a failing setup, or an earlier entry's output
 * could not be published (dogfood-26 ruling 4).
 */
export class Skipped extends Schema.TaggedClass<Skipped>()("Skipped", {}) {}

/**
 * The holder's report of the command was lost: the holder died, its group
 * survived its kill, or `tl` was interrupted (dogfood-26 ruling 4, owner
 * confirmed). `reason` names the holder's result.
 */
export class Lost extends Schema.TaggedClass<Lost>()("Lost", {
  reason: Schema.String,
}) {}

/** How one check entry ended; see the members. */
export const CheckEnding = Schema.Union([
  Exited,
  TimedOut,
  Signaled,
  NotStarted,
  Skipped,
  Lost,
])
/** How one check entry ended; see {@link CheckEnding}. */
export type CheckEnding = typeof CheckEnding.Type

/**
 * Why a check gives no result (dogfood-26 rulings 4 and 5): the export
 * failed, setup did not exit 0, a command was lost, an output could not
 * be published, or the check was interrupted (a reading of a check with no
 * end whose processes are gone, never appended). The log's vocabulary:
 * the read-only reason `TimedOut` (check-read-outcome.ts, dogfood-35) is
 * not here, so `CheckEnded` refuses it. Left out of the closed-name lint
 * list, as `ChangeAuthors` is.
 */
export const CheckNotRunReasons = {
  ExportFailed: "ExportFailed",
  SetupFailed: "SetupFailed",
  CommandLost: "CommandLost",
  OutputUnpublished: "OutputUnpublished",
  Interrupted: "Interrupted",
} as const

/** Why a check gives no result; see {@link CheckNotRunReasons}. */
export const CheckNotRunReason = Schema.Literals(
  Record.values(CheckNotRunReasons),
)
/** Why a check gives no result; see {@link CheckNotRunReasons}. */
export type CheckNotRunReason = typeof CheckNotRunReason.Type

/** Setup, if any, and every command exited 0. */
export class Passed extends Schema.TaggedClass<Passed>()("Passed", {}) {}

/**
 * Setup, if any, exited 0, every command has an ending other than `Lost`,
 * and at least one did not exit 0.
 */
export class Failed extends Schema.TaggedClass<Failed>()("Failed", {}) {}

/** The check gives no result, for `reason`; it is not a completed check. */
export class NotRun extends Schema.TaggedClass<NotRun>()("NotRun", {
  reason: CheckNotRunReason,
}) {}

/**
 * How a check ended, as its `CheckEnded` records it; see the members. What
 * is printed and judged is its read outcome (check-read-outcome.ts).
 */
export const CheckOutcome = Schema.Union([Passed, Failed, NotRun])
/** How a check ended; see {@link CheckOutcome}. */
export type CheckOutcome = typeof CheckOutcome.Type
