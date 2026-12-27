// What `status` runs over (plan "Commands and their prerequisites";
// review item B11): only reads. It has no lock, no ledger transaction and
// no capability that publishes or appends, so the type itself keeps
// status from writing. Production builds it in production-status.ts over
// stores opened read-only; a test passes its own. Since dogfood-54 it also
// holds the state directory's reads the finding ledger is built from.
import type { Effect, Option } from "effect"
import type {
  LoggedEvent,
  LogPosition,
  ProjectLogError,
} from "../domain/events.ts"
import type { Revision } from "../domain/ids.ts"
import type { RecordedGitIdentity } from "../domain/session.ts"
import type { StoreVersionNewer } from "../domain/store-version.ts"
import type {
  GitCommandFailed,
  GitOutputUndecodable,
} from "../domain/worktree-errors.ts"
import type {
  LedgerBusy,
  LedgerError,
  LedgerSnapshot,
} from "../domain/ledger.ts"
import type { StateFiles } from "../runtime/state-files.ts"
import type { StateDirectory } from "./account-handoff.ts"
import type { SessionCapabilities, SessionSettings } from "./session-context.ts"
import type { ListKeptRefs } from "./snapshot-keeper.ts"

/**
 * The project log as `status` reads it, read only: every event after a
 * position, in order. Each read may be its own snapshot, so in production
 * a read may also find the log stamped newer since the open
 * (`StoreVersionNewer`; correction 6, F1 of review mxezsfjl-askovh).
 */
export interface StatusLog {
  /** Every event written after `position`, in order. */
  readonly readFrom: (
    position: LogPosition,
  ) => Effect.Effect<
    ReadonlyArray<LoggedEvent>,
    ProjectLogError | StoreVersionNewer
  >
}

/**
 * `close --finished`'s HEAD read of the session worktree `identity`, as
 * close reads it (`headRead`, handoff.ts): `git rev-parse HEAD` through
 * the runner pinned to the recorded identity, read-only. A git failure
 * keeps its `GitCommandFailed`, output that is not one revision is
 * `GitOutputUndecodable`.
 */
export type ReadSessionHead = (
  identity: RecordedGitIdentity,
) => Effect.Effect<Revision, GitCommandFailed | GitOutputUndecodable>

/** What `status` reads of the state directory: the log and its files. */
export interface StatusStoreReads {
  /** The project log, read only. */
  readonly log: StatusLog
  /**
   * The state files, read only: `read`, and `readIfPresent`, through which
   * an awaited unusable review's handoff is read once for `correct`'s
   * fact, a missing file apart from a failed read (dogfood-34; F2 of
   * review mxgu14uj-is0agc).
   */
  readonly stateFiles: Pick<StateFiles, "read" | "readIfPresent">
  /**
   * Whether lstat finds a regular file, not a link, at a path; false for
   * anything else and when lstat fails. Status names an incomplete
   * review's findings file only then (owner ruling R5 of dogfood-33).
   */
  readonly regularFilePresent: (path: string) => Effect.Effect<boolean>
  /**
   * The state directory and its reads as `tl account` makes them: names,
   * lstat, and regular files read without blocking or following a link.
   * The finding ledger is read through them (dogfood-54 ruling 9).
   */
  readonly stateDirectory: StateDirectory
}

/** The read-only capabilities `status` runs over. */
export interface StatusCapabilities
  extends
    StatusStoreReads,
    Pick<
      SessionCapabilities,
      "readProcesses" | "readClientVersion" | "checkWorktree" | "nowMono"
    > {
  /**
   * Every ledger row, read in one transaction that never takes the write
   * lock; none when there is no ledger file.
   */
  readonly ledgerRows: Effect.Effect<
    Option.Option<LedgerSnapshot>,
    LedgerError | LedgerBusy
  >
  /**
   * Every ref under `refs/tarlatan/` in the recorded worktree's repository,
   * read only (dogfood-8 owner ruling 6); it fails with the reason when
   * git cannot run, which status reports as the listing skipped.
   */
  readonly listKeptRefs: ListKeptRefs
  /**
   * Close's HEAD read for `next` (dogfood-28 owner ruling 4): some where
   * status runs its worktree check (a target in force, no layout refused,
   * git's HOME usable), none where it does not, so there `next` reads
   * nothing and judges close with no HEAD, its setup presumed.
   */
  readonly readSessionHead: Option.Option<ReadSessionHead>
}

/** The capabilities and settings `status` runs over. */
export interface StatusContext {
  readonly capabilities: StatusCapabilities
  readonly settings: Pick<
    SessionSettings,
    | "taskReview"
    | "pins"
    | "acceptedPins"
    | "models"
    | "estimates"
    | "admission"
    | "testCommands"
    | "checks"
  >
}
