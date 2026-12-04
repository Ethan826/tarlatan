// What every assisted-session command runs over (plan "Injected
// capabilities"): the capabilities Program receives, never chooses by a
// flag, and the settings from the configuration. Production builds them
// in production.ts; a test passes its own, such as a fake `StartClient`.
import { Effect, Option, Schema } from "effect"
import type { Scope } from "effect"
import {
  type AttributeSourcesRefused,
  AttributeSourcesUnread,
} from "../domain/attributes.ts"
import type { Client } from "../domain/clients.ts"
import type {
  CodexHomeRefused,
  CodexLoginMissing,
} from "../domain/codex-home.ts"
import type { MonoStamp } from "../domain/clock.ts"
import type {
  LockHeld,
  ProjectLog,
  ProjectLogError,
  WorktreeCreated,
} from "../domain/events.ts"
import { type ProjectId, Revision } from "../domain/ids.ts"
import type { LedgerStore } from "../domain/ledger.ts"
import type { Role } from "../domain/roles.ts"
import type { RecordedGitIdentity } from "../domain/session.ts"
import type {
  SnapshotIndexFailed,
  SnapshotObjectFormatRefused,
  SnapshotPreflightRefused,
  SnapshotRefused,
  SnapshotStepFailed,
} from "../domain/snapshot.ts"
import type {
  GitCommandFailed,
  GitOutputUndecodable,
  PathUnreadable,
} from "../domain/worktree.ts"
import type { AdmissionContext } from "../features/admission.ts"
import type { ConfiguredTestCommand } from "../domain/test-commands.ts"
import type { TaskReviewSetting } from "../domain/task-rulings.ts"
import type { InspectPath } from "../runtime/file-presence.ts"
import type {
  ReadClientVersion,
  ReadProgramVersion,
} from "../runtime/client-version.ts"
import type { RemoveTree } from "../runtime/remove-tree.ts"
import type { WalkFiles } from "../runtime/file-walk.ts"
import type { GitOutput } from "../runtime/git.ts"
import type { ReadProcesses } from "../runtime/processes.ts"
import type { StartClient } from "../runtime/spawn.ts"
import type { StateFiles } from "../runtime/state-files.ts"
import type { PublishClaudeProfile } from "./claude-profile.ts"
import type { Restorer } from "./restore.ts"
import type { SnapshotKeeper } from "./snapshot-keeper.ts"

/**
 * The startup worktree check (plans B11a to B11d) judged the recorded
 * worktree unready: it is not listed, locked and identified as recorded,
 * its record is invalid, or its attribute sources are refused; `reason`
 * says why. `head` is the worktree's HEAD when the check read it beside a
 * refusal of the attribute sources, so a moved HEAD is still seen (owner
 * finding F2, dogfood-3a round 1). It is none by default. A check that
 * could not run is a {@link WorktreeCheckUnrun} instead (review item R01).
 */
export class WorktreeUnready extends Schema.TaggedError<WorktreeUnready>()(
  "WorktreeUnready",
  {
    reason: Schema.String,
    head: Schema.Option(Revision).pipe(
      Schema.withConstructorDefault(Effect.succeed(Option.none())),
    ),
  },
) {}

/**
 * The startup worktree check could not run: a git command failed or
 * printed what does not decode, the recorded path could not be
 * inspected, or an attribute source could not be read while every source
 * that was read passed (`AttributeSourcesUnread`). These are failures,
 * never a judgment of the worktree, so a launch stopped by one keeps
 * every armed waiver (review item R01; owner ruling on B11c and R01,
 * 2026-11-20).
 */
export type WorktreeCheckUnrun =
  | AttributeSourcesUnread
  | GitCommandFailed
  | GitOutputUndecodable
  | PathUnreadable

/**
 * The startup check read the worktree's HEAD and then could not read an
 * attribute source (`unread`). Only `status` keeps `head` from it, so it
 * still reports a moved HEAD (owner finding F3, dogfood-3a round 2). Every
 * other command stops with `unread` itself, so a launch keeps its waivers.
 */
export class UnreadAtHead extends Schema.TaggedError<UnreadAtHead>()(
  "UnreadAtHead",
  {
    unread: AttributeSourcesUnread,
    head: Revision,
  },
) {}

/**
 * Runs the startup worktree check on the recorded supervisor worktree and
 * returns its HEAD. Fails with `WorktreeUnready` when it judges the
 * worktree unready and with a {@link WorktreeCheckUnrun} when it could
 * not run. Production runs `identifyWorktree`, then `git
 * rev-parse HEAD` through the runner pinned to the record, then the
 * attribute check on `base`, the open session's base, or on that HEAD
 * when no session is open (batch review B07). An attribute source it
 * could not read after a successful HEAD read is {@link UnreadAtHead}.
 */
export type CheckWorktree = (
  recorded: WorktreeCreated,
  base: Option.Option<Revision>,
) => Effect.Effect<
  Revision,
  WorktreeUnready | WorktreeCheckUnrun | UnreadAtHead
>

/**
 * Why a snapshot was not taken: refused before staging
 * (`SnapshotPreflightRefused`, review finding B08), or refused by the raw
 * checks (`SnapshotRefused`).
 */
export type SnapshotFailure =
  | SnapshotObjectFormatRefused
  | SnapshotPreflightRefused
  | SnapshotRefused
  | SnapshotStepFailed
  | SnapshotIndexFailed
  | GitCommandFailed

/** Why the handoff's attribute check or snapshot stopped a command. */
export type HandoffGitFailure =
  AttributeSourcesRefused | AttributeSourcesUnread | SnapshotFailure

/**
 * The git work of a handoff (plan "Write protocol", step 2; "Snapshot
 * identity and raw checks"), in the supervisor worktree with git pinned
 * to the session's recorded identity (plan B11d). Program calls it only
 * after the owner's attestation and every other prerequisite passed, so
 * nothing is staged before them.
 */
export interface HandoffGit {
  /**
   * The worktree's HEAD, by `git rev-parse HEAD` alone: no identity or
   * attribute check (owner ruling of 2026-11-23, for `close --finished`).
   * A failed or undecodable read keeps its own failure.
   */
  readonly readHead: () => Effect.Effect<
    Revision,
    GitCommandFailed | GitOutputUndecodable
  >
  /**
   * The attribute-source check (plan B11c) again, against `base`: refused
   * when a source that was read is refused, unread when the only reason
   * to stop is a failed read.
   */
  readonly checkAttributes: (
    base: Revision,
  ) => Effect.Effect<
    void,
    AttributeSourcesRefused | AttributeSourcesUnread | GitCommandFailed
  >
  /** The snapshot from `base`: its tree when every entry passes the raw checks. */
  readonly snapshot: (
    base: Revision,
  ) => Effect.Effect<Revision, SnapshotFailure>
  /** The raw run of `git diff-tree -r -z --name-status <base> <tree>`. */
  readonly changedPaths: (
    base: Revision,
    tree: Revision,
  ) => Effect.Effect<GitOutput, GitCommandFailed>
}

/** The capabilities a session command runs over. */
export interface SessionCapabilities {
  readonly log: ProjectLog
  readonly ledger: LedgerStore
  /** Takes the project lock for the scope, or fails at once with `LockHeld`. */
  readonly lock: Effect.Effect<void, LockHeld | ProjectLogError, Scope.Scope>
  readonly startClient: StartClient
  readonly readProcesses: ReadProcesses
  readonly readClientVersion: ReadClientVersion
  readonly stateFiles: StateFiles
  /** Publishes Claude's editing profile for a session's recorded git identity, before admission (batch review B03). */
  readonly publishClaudeProfile: PublishClaudeProfile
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
  /** A fresh identifier slug for a session, operation, grant or waiver. */
  readonly newId: Effect.Effect<string>
  /** The monotonic clock now; none while no clock mechanism exists (design O11). */
  readonly nowMono: Effect.Effect<Option.Option<MonoStamp>>
  /** Shows one line of a client's output to the owner as it arrives. */
  readonly show: (line: string) => Effect.Effect<void>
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
  /** Lists every file under a directory tree: a review's walk of the reviewer's sessions tree for its rollout. */
  readonly walkFiles: WalkFiles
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
  /**
   * Resolves a task path and reads the regular file there through one
   * descriptor, as `task review` reads it (dogfood-18 owner ruling 4):
   * `session open` reads its task file through it, with no byte cap.
   */
  readonly inspectPath: InspectPath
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

/** The settings a session command reads, from the configuration. */
export interface SessionSettings {
  readonly project: ProjectId
  /** Where published state files go: task copies, raw output and handoffs. */
  readonly stateDir: string
  /** Each client's pinned `--version` output, trimmed (decision P4). */
  readonly pins: Readonly<Record<Client, string>>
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
  /**
   * The configuration's `taskReview` (dogfood-18 owner ruling 5): with
   * `required`, `session open` refuses a task with no usable review at its
   * digest.
   */
  readonly taskReview: TaskReviewSetting
}

/** A session command's capabilities and settings. */
export interface SessionContext {
  readonly capabilities: SessionCapabilities
  readonly settings: SessionSettings
}
