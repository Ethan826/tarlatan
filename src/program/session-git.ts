// The git work a session command asks of its context: the startup
// worktree check with its failures, and the handoff's snapshot and diff;
// apart from the capabilities because status and the launch plans name
// these types without the rest.
import { Effect, Option, Schema } from "effect"
import {
  type AttributeSourcesRefused,
  AttributeSourcesUnread,
} from "../domain/attributes.ts"
import type { WorktreeCreated } from "../domain/events.ts"
import type { IgnoredEntry } from "../domain/protected-names.ts"
import { Revision } from "../domain/ids.ts"
import type {
  SnapshotIndexFailed,
  SnapshotObjectFormatRefused,
  SnapshotRefused,
  SnapshotStepFailed,
} from "../domain/snapshot.ts"
import type { SnapshotPreflightRefused } from "../domain/snapshot-preflight.ts"
import type {
  GitCommandFailed,
  GitOutputUndecodable,
  PathUnreadable,
} from "../domain/worktree-errors.ts"
import type { GitOutput } from "../runtime/git-runners.ts"
import type { ChangedPathsUnread } from "./session-errors.ts"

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

/** Why the attribute-source check stopped: refused, unread or git failed. */
export type AttributeCheckFailure =
  AttributeSourcesRefused | AttributeSourcesUnread | GitCommandFailed

/**
 * The git work of a handoff (plan "Write protocol", step 2; "Snapshot
 * identity and raw checks"), in the supervisor worktree with git pinned
 * to the session's recorded identity (plan B11d). Program calls it only
 * after the owner's attestation and every other prerequisite passed, so
 * nothing is staged before them. It also reads the paths two trees differ
 * in ({@link PathChangesGit}).
 */
export interface HandoffGit extends PathChangesGit, TreeListingGit, IgnoredGit {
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
  ) => Effect.Effect<void, AttributeCheckFailure>
  /**
   * The snapshot from `base`: its tree when every entry passes the raw checks.
   */
  readonly snapshot: (
    base: Revision,
  ) => Effect.Effect<Revision, SnapshotFailure>
  /** The raw run of `git diff-tree -r -z --name-status <base> <tree>`. */
  readonly changedPaths: (
    base: Revision,
    tree: Revision,
  ) => Effect.Effect<GitOutput, GitCommandFailed>
}

/** The git listing of a whole tree, directories included. */
export interface TreeListingGit {
  /**
   * The raw run of `git ls-tree --full-tree -r -t -z <tree>`, every entry
   * of `tree`, trees included, through the pinned text runner: the start
   * tree's nested protected paths of a Codex editing profile (Codex
   * editing design, "The named profile").
   */
  readonly listTree: (
    tree: Revision,
  ) => Effect.Effect<GitOutput, GitCommandFailed>
}

/** The git read of the paths two trees differ in, for drift and a change. */
export interface PathChangesGit {
  /**
   * The raw run of `git diff-tree -r -z --no-renames <from> <to>`, the
   * drift's and a change's paths (dogfood-22 owner ruling 7), through the
   * pinned text runner.
   */
  readonly pathChanges: (
    from: Revision,
    to: Revision,
  ) => Effect.Effect<GitOutput, GitCommandFailed>
}

/**
 * The read of the ignored untracked paths with a protected component, which
 * no snapshot holds (Codex editing design, D2; review finding R1 of
 * 2026-12-08).
 */
export interface IgnoredGit {
  /**
   * Every such path in the worktree, with what is there, from `git
   * ls-files -z --others --ignored --exclude-standard` over the protected
   * names through the pinned text runner, each entry read with `lstat`
   * (ignored-protected.ts). Fails with `ChangedPathsUnread` when the run
   * fails, exits non-zero or prints what does not decode, or an entry
   * cannot be read.
   */
  readonly ignoredProtected: () => Effect.Effect<
    ReadonlyArray<IgnoredEntry>,
    ChangedPathsUnread
  >
}
