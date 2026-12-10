// What `tl check` and `tl check waive` run over (shared session record
// design, section 4; dogfood-26 rulings 3 to 7): a session command's log,
// git, process and output capabilities, with no ledger, client or clock;
// the export of a tree, one entry's run under `tl-test`'s holder, the
// check's own files and the follower of an entry's output, each injected
// so a test passes its own; the settings;
// and the result `tl check` prints.
import { type Effect, type Option, Schema } from "effect"
import { CheckEnding, type ChecksSetting } from "../domain/check-endings.ts"
import { DurationMillis } from "../domain/check-events.ts"
import { ReadCheckOutcome } from "../domain/check-read-outcome.ts"
import type { PositionMoved, ProjectLogError } from "../domain/events.ts"
import { OpId, Revision } from "../domain/ids.ts"
import type { RecordedGitIdentity } from "../domain/session.ts"
import type { EndedRun } from "../domain/test-holder.ts"
import type { TestDidNotStart } from "../domain/test-runs.ts"
import type { CheckFiles } from "../runtime/check-files.ts"
import type { SessionCapabilities } from "./session-context.ts"

/** The owner's options for `tl check`: `--again`. */
export interface CheckOptions {
  readonly again: boolean
}

/**
 * The export of a check failed: git could not fill the temporary index
 * from the tree or check it out under the prefix, for `reason`.
 */
export class CheckExportFailed extends Schema.TaggedError<CheckExportFailed>()(
  "CheckExportFailed",
  { reason: Schema.String },
) {}

/**
 * Exports `tree` of the worktree `identity` into the directory `prefix`
 * (ending in `/`), with no git directory, through a temporary index in
 * `stateDir`, never the worktree's own (dogfood-26 ruling 4).
 */
export type ExportTree = (
  identity: RecordedGitIdentity,
  tree: Revision,
  prefix: string,
) => Effect.Effect<void, CheckExportFailed>

/**
 * One entry to run under the holder: its argv, its directory and whole
 * environment, the run's directory, the output file's descriptor and the
 * time limit in seconds.
 */
export interface EntryRun {
  readonly argv: readonly [string, ...Array<string>]
  readonly cwd: string
  readonly env: Readonly<Record<string, string>>
  readonly runDirectory: string
  readonly outputDescriptor: number
  readonly timeLimitSeconds: number
}

/** A failed append of the log: its position moved, or the store failed. */
export type AppendFailure = PositionMoved | ProjectLogError

/**
 * Runs one entry in its own group under `tl-test`'s holder with
 * `tl-test`'s two graces, calling `started` with the holder's pid once it
 * has spawned and before the command is sent to it (dogfood-26 ruling 5),
 * so the command never starts unless `started` succeeded. Fails with
 * `TestDidNotStart` when the holder or the command could not start, and
 * as `started` failed, its holder's group killed, when it fails.
 */
export type RunEntry = (
  run: EntryRun,
  started: (holderPid: number) => Effect.Effect<void, AppendFailure>,
) => Effect.Effect<EndedRun, TestDidNotStart | AppendFailure>

/**
 * Starts following an entry's output open at `descriptor` and gives the
 * effect that finishes the follow (check-follow.ts). Production passes the
 * follower only for `--follow` and otherwise one that reads nothing, so a
 * plain check never reads, copies or decodes its output while it runs
 * (correction F3 of review mxene088-rc78xu).
 */
export type FollowEntry = (
  descriptor: number,
) => Effect.Effect<Effect.Effect<void>>

/** The session capabilities a check uses: no ledger, client or clock. */
type CheckSessionCapability =
  | "log"
  | "lock"
  | "stateFiles"
  | "newId"
  | "checkWorktree"
  | "handoffGit"
  | "readProcesses"
  | "ownProcessId"
  | "removeTree"
  | "warn"
  | "show"
  | "announce"
  | "parentEnvironment"

/** The capabilities `tl check` and `tl check waive` run over. */
export interface CheckCapabilities extends Pick<
  SessionCapabilities,
  CheckSessionCapability
> {
  readonly exportTree: ExportTree
  readonly runEntry: RunEntry
  readonly checkFiles: CheckFiles
  readonly followEntry: FollowEntry
}

/** The settings of a check: the state directory and the `checks` block. */
export interface CheckSettings {
  readonly stateDir: string
  readonly checks: Option.Option<ChecksSetting>
}

/** A check's capabilities and settings. */
export interface CheckContext {
  readonly capabilities: CheckCapabilities
  readonly settings: CheckSettings
}

/** One entry of a check as `tl check` prints it. */
export const PrintedEntry = Schema.Struct({
  name: Schema.String,
  ending: CheckEnding,
  durationMs: DurationMillis,
})
/** One printed entry; see {@link PrintedEntry}. */
export type PrintedEntry = typeof PrintedEntry.Type

/**
 * What `tl check` prints as its one JSON document (dogfood-26 ruling 6):
 * the check's operation, the tree it exported, its read outcome
 * (`NotRun(TimedOut)` when a command timed out, dogfood-35 ruling 5) and
 * each entry it recorded with its own ending and duration. Printed with
 * exit 0 for every outcome, `Failed` and `NotRun` included.
 */
export const CheckResult = Schema.Struct({
  opId: OpId,
  tree: Revision,
  outcome: ReadCheckOutcome,
  commands: Schema.Array(PrintedEntry),
})
/** What `tl check` prints; see {@link CheckResult}. */
export type CheckResult = typeof CheckResult.Type
