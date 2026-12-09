// What every assisted-session command runs over (plan "Injected
// capabilities"): the capabilities Program receives, never chooses by a
// flag, and the settings from the configuration. Production builds them
// in production.ts; a test passes its own, such as a fake `StartClient`.
import { Effect, Option } from "effect"
import type { Scope } from "effect"
import type { ChecksSetting } from "../domain/check-endings.ts"
import type { CodexPinSettings } from "../domain/client-pins.ts"
import type {
  CodexHomeRefused,
  CodexLoginMissing,
} from "../domain/codex-home.ts"
import type { MonoStamp } from "../domain/clock.ts"
import type { LockHeld, ProjectLog, ProjectLogError } from "../domain/events.ts"
import { type OpId, type ProjectId } from "../domain/ids.ts"
import type { LedgerStore } from "../domain/ledger.ts"
import type { ProcessId } from "../domain/process.ts"
import type { Role } from "../domain/roles.ts"
import type { RecordedGitIdentity } from "../domain/session.ts"
import type { AdmissionContext } from "../features/admission.ts"
import type { ConfiguredTestCommand } from "../domain/test-commands.ts"
import type { OpenSettings } from "./open-settings.ts"
import type { InspectPath } from "../runtime/file-presence.ts"
import type { ReadRegularFile } from "../runtime/regular-file-read.ts"
import type {
  ReadClientVersion,
  ReadProgramVersion,
} from "../runtime/client-version.ts"
import type { RemoveTree } from "../runtime/remove-tree.ts"
import type { WalkFiles } from "../runtime/file-walk.ts"
import type { ReadProcesses } from "../runtime/processes.ts"
import type { StartClient } from "../runtime/client-launch.ts"
import type { StateFiles } from "../runtime/state-files.ts"
import type { PublishClaudeProfile } from "./claude-profile.ts"
import type { Restorer } from "./restore.ts"
import type { SnapshotKeeper } from "./snapshot-keeper.ts"
import type { CheckWorktree, HandoffGit } from "./session-git.ts"

/**
 * The capabilities a session command runs over: the sum of {@link
 * LogCapabilities}, {@link GitCapabilities}, {@link ClientCapabilities} and
 * {@link LaunchCapabilities}.
 */
export interface SessionCapabilities
  extends
    LogCapabilities,
    GitCapabilities,
    ClientCapabilities,
    LaunchCapabilities {}

/** What a command reads and writes: the project log, its files and paths. */
export interface LogCapabilities {
  readonly log: ProjectLog
  readonly ledger: LedgerStore
  /** Takes the project lock for the scope, or fails at once with `LockHeld`. */
  readonly lock: Effect.Effect<void, LockHeld | ProjectLogError, Scope.Scope>
  readonly stateFiles: StateFiles
  /** A fresh identifier slug for a session, operation, grant or waiver. */
  readonly newId: Effect.Effect<string>
  /**
   * The monotonic clock now; none while no clock mechanism exists (design O11).
   */
  readonly nowMono: Effect.Effect<Option.Option<MonoStamp>>
  /**
   * Lists every file under a directory tree: a review's walk of the reviewer's
   * sessions tree for its rollout.
   */
  readonly walkFiles: WalkFiles
  /**
   * Resolves a task path and reads the regular file there through one
   * descriptor, as `task review` does: `session open` reads its task so.
   */
  readonly inspectPath: InspectPath
  /** Reads a check's output for a review's brief, never blocking (F1). */
  readonly readRegularFile: ReadRegularFile
}

/** What a command asks of git in the recorded worktree. */
export interface GitCapabilities {
  readonly checkWorktree: CheckWorktree
  /** The handoff's git work for a session's recorded worktree. */
  readonly handoffGit: (identity: RecordedGitIdentity) => HandoffGit
  /**
   * Taking and keeping snapshots by ref, and deleting a session's refs,
   * for a recorded worktree (dogfood-8 owner ruling 8): at open, at
   * `implement`'s start, at every end and at `close --finished`, and the
   * keeping of a review's or a correction's start tree.
   */
  readonly keeper: (identity: RecordedGitIdentity) => SnapshotKeeper
  /**
   * The restore of a kept tree onto a recorded worktree, its pre-check and
   * its steps (dogfood-8b owner ruling 6): `retry` and `back-up` run it,
   * in the order they share (restore-command.ts; dogfood-8c).
   */
  readonly restorer: (identity: RecordedGitIdentity) => Restorer
}

/**
 * What a launch shows the owner while it runs, apart from its result
 * (dogfood-19 owner rulings 2 and 3).
 */
export interface OutputCapabilities {
  /**
   * Shows one line of a client's output to the owner as it arrives. A unary
   * function of the line, never a variadic one (dogfood-18 R1).
   * Production's writes the line to stderr when the command was given
   * `--follow` and does nothing otherwise.
   */
  readonly show: (line: string) => Effect.Effect<void>
  /**
   * Announces a launch's operation once the batch holding its intent is
   * appended, whatever `--follow` says. Production's writes the
   * `Launching` line on stderr.
   */
  readonly announce: (opId: OpId) => Effect.Effect<void>
}

/** What a command reads of the machine's processes (dogfood-21). */
export interface ProcessCapabilities {
  /**
   * Reads the process listing in a zone: the local one for `status`'s
   * evidence, UTC for the launcher record (dogfood-21 owner ruling 1).
   */
  readonly readProcesses: ReadProcesses
  /**
   * The pid of the `tl` process running the command, recorded with a
   * launch's intent in `LauncherRecorded` (dogfood-21 owner ruling 3).
   * Production's reads `process.pid` in Runtime.
   */
  readonly ownProcessId: Effect.Effect<ProcessId>
}

/** What a command runs of a client: its process, its version and profile. */
export interface ClientCapabilities
  extends OutputCapabilities, ProcessCapabilities {
  readonly startClient: StartClient
  readonly readClientVersion: ReadClientVersion
  /**
   * Publishes Claude's editing profile for a session's recorded git identity,
   * before admission (batch review B03).
   */
  readonly publishClaudeProfile: PublishClaudeProfile
  /**
   * Tarlatan's own environment; a client gets it minus every `GIT_*`
   * variable (decision P2), and the reviewer also minus every `CODEX_*`
   * and `OPENAI_*` variable, with its own `HOME` and `CODEX_HOME`
   * (dogfood-9 owner ruling 3).
   */
  readonly parentEnvironment: Readonly<Record<string, string>>
  /**
   * Prepares the reviewer's Codex home in the state directory and checks
   * the reviewer's own login there (dogfood-9 owner rulings 4 and 5);
   * only `review` runs it. Production's is `preparedCodexHome`
   * (codex-home.ts), run on demand, never when the context is built.
   */
  readonly prepareCodexHome: Effect.Effect<
    void,
    CodexHomeRefused | CodexLoginMissing
  >
}

/** What a launch with test commands needs of the machine. */
export interface LaunchCapabilities {
  /**
   * Reads `<node> --version` for a launch with test commands, with every
   * `NODE_*` and `BUN_*` variable cleared (dogfood-11 ruling 4). Only
   * `implement` and `correct` with test commands run it; without them no
   * Node is looked up.
   */
  readonly readNodeVersion: ReadProgramVersion
  /**
   * Removes a launch's temporary directory, already renamed out of the
   * sandbox's reach, once the step has settled (dogfood-11 ruling 8).
   * Production's runs `/usr/bin/python3`'s `shutil.rmtree`
   * (remove-tree.ts).
   */
  readonly removeTree: RemoveTree
  /**
   * Shows the owner one line on the command's error output: a temporary
   * directory left in place or not removed (dogfood-11 ruling 8), or a line
   * of `session open`'s task-review check (dogfood-18 owner ruling 4).
   * Never an event, and never a failure of the step.
   */
  readonly warn: (line: string) => Effect.Effect<void>
}

/**
 * Where a launch with test commands finds what it does not configure
 * (dogfood-11 rulings 2 to 4), injected so tests use their own: the home
 * directory, under which the `writablePaths` cache roots lie; the scratch
 * directory, `<HOME>/.tarlatan/scratch` in production, where each launch's
 * temporary directory is made; and the running tarlatan's root, which
 * holds `src/facade/tl-test.ts` and `node_modules`; and tarlatan's own
 * working directory, from which a relative `PATH` entry is resolved when
 * Node is looked for (correction 3, finding F3); and the client's own
 * default writable area, `/private/tmp/claude-<uid>` in production, whose
 * device and inode the launch's refusals compare when it exists (owner's
 * ruling R2, correction 4, finding F1). The first two are none when
 * `HOME` is unset, which refuses a launch with test commands. The working
 * directory and the client's area are reads, run only by a launch with
 * test commands, so a command without them makes neither (C10; correction
 * 5, finding F3).
 */
export interface TestRoots {
  readonly home: Option.Option<string>
  readonly scratchRoot: Option.Option<string>
  readonly tarlatanRoot: string
  readonly workingDirectory: Effect.Effect<string>
  readonly clientArea: Effect.Effect<string>
}

/**
 * The settings a session command reads, from the configuration, with what
 * `session open` alone reads ({@link program/open-settings!OpenSettings}),
 * and the client pins beside the Codex versions the owner accepted
 * (`CodexPinSettings`; dogfood-29 ruling 4).
 */
export interface SessionSettings extends OpenSettings, CodexPinSettings {
  readonly project: ProjectId
  /** Where published state files go: task copies, raw output and handoffs. */
  readonly stateDir: string
  /** Each role's grant estimate in points (decision P5). */
  readonly estimates: Readonly<Record<Role, number>>
  readonly admission: AdmissionContext
  /**
   * The check commands from the configuration, in its order: `implement`
   * and `correct` pass this one list to both the editing profile and the
   * brief, so the two cannot differ (dogfood-3b).
   */
  readonly checkCommands: ReadonlyArray<string>
  /**
   * The test commands from the configuration, in its order (dogfood-11):
   * `implement` and `correct` pass this one list to the launch file, the
   * profile and the brief. Empty, nothing new is created or looked up.
   */
  readonly testCommands: ReadonlyArray<ConfiguredTestCommand>
  /** The roots of a launch with test commands; see {@link TestRoots}. */
  readonly testRoots: TestRoots
  /** The `checks` block, none when not configured (dogfood-27 rulings). */
  readonly checks: Option.Option<ChecksSetting>
  /** Names a Codex review points at `<tmp>/cache/<NAME>` (dogfood-33). */
  readonly reviewerCacheVariables: ReadonlyArray<string>
}

/** A session command's capabilities and settings. */
export interface SessionContext {
  readonly capabilities: SessionCapabilities
  readonly settings: SessionSettings
}
