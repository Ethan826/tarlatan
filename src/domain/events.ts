// The project log's events (design "Operations, checkpoints and
// recovery", "Holds (S7)", "Supervisor worktree", "Stages, review queue and
// scheduler", "Pre-approved backlog"). Each project has its own
// append-only log; holds, the review queue, the backlog and recovery are
// folds of it. A step's outcome and a commit's outcome reuse Domain's
// outcome types, and a hold's creation carries the hold itself.
// The members live in step-events.ts, owner-events.ts,
// worktree-events.ts, session-events.ts, session-review-events.ts (the
// review's records), retry-events.ts (snapshots, retry and back-up),
// task-review-events.ts (the task review's, dogfood-17) and
// task-ruling-events.ts (task rulings and `session open`'s task-review
// check, dogfood-18), step-cost.ts (a step's cost, dogfood-20),
// launcher.ts (the process that runs a launch, dogfood-21),
// change-events.ts (a logged hand edit, dogfood-22) and the
// union of them in project-event.ts; this
// module holds the positions, errors and the log capability, and
// re-exports every member so importers see one module.
import { Schema } from "effect"
import type { Effect } from "effect"
import { ProjectEvent } from "./project-event.ts"

/** The step events; see step-events.ts. */
export { Intended, Launched, Finished, CommitRecorded } from "./step-events.ts"

/** The owner events; see owner-events.ts. */
export {
  Approved,
  PreApproved,
  Waived,
  WaiverExpired,
  Released,
  Adopted,
  Reconciliations,
  Reconciliation,
  Reconciled,
  ProtectedReleased,
} from "./owner-events.ts"

/** The worktree, queue and request events; see worktree-events.ts. */
export {
  ReviewQueued,
  Unwound,
  TrancheEnded,
  LedgerBound,
  WorktreeIntended,
  WorktreeCreated,
  Rebased,
  BaseRequested,
  UnwindRequested,
  RestoreRequested,
  RequestCompleted,
  HoldCreated,
} from "./worktree-events.ts"

/** The assisted session's events; see session-events.ts and its siblings. */
export {
  SessionOpened,
  ReportRecorded,
  HandoffApproved,
  HandoffRejected,
  ReviewChecked,
  StepEndedByOwner,
  SessionClosed,
} from "./session-events.ts"
export {
  BriefRecorded,
  FindingsRecorded,
  RulingAdded,
  FindingOverruled,
  FindingOverruledElsewhere,
  OverruleAppended,
  RoundsGranted,
  ReviewRolloutRecorded,
  ReviewRolloutMissing,
  FromTaskRuling,
} from "./session-review-events.ts"
export { FindingSettled } from "./settlement-events.ts"
export {
  SnapshotTaken,
  SnapshotKept,
  RetryRequested,
  StepRetried,
  RetryIncomplete,
  RetryUnverified,
  BackUpRequested,
  BackedUp,
  BackUpIncomplete,
  BackUpUnverified,
} from "./retry-events.ts"
export {
  BackUpToOpen,
  BackUpToAttempt,
  BackUpTarget,
} from "./session-commands.ts"

/**
 * The task rulings' events and `session open`'s check; see
 * task-ruling-events.ts.
 */
export {
  TaskRulingAdded,
  CheckedReview,
  TaskReviewChecked,
} from "./task-ruling-events.ts"

/** The task review's events; see task-review-events.ts. */
export {
  RecordedFile,
  TaskReviewInclude,
  TaskReviewIntended,
  WorktreeClean,
  WorktreeUncommitted,
  ReviewedWorktree,
  TaskReviewLaunched,
  RolloutRecorded,
  RolloutMissing,
  TaskReviewRollout,
  TaskReviewFiles,
  TaskReviewRecorded,
} from "./task-review-events.ts"

/** A step's or task review's cost; see step-cost.ts. */
export {
  ClaudeCost,
  CodexCost,
  NoCostReported,
  CostRawUnreadable,
  ReportedCost,
  StepCostRecorded,
} from "./step-cost.ts"

/** The process that runs a launch; see launcher.ts. */
export { LauncherRecorded } from "./launcher.ts"

/** A logged hand edit (dogfood-22); see change-events.ts. */
export { ChangeRecorded } from "./change-events.ts"

/**
 * A departure from the schedule, a review's scope and a waived gate
 * (dogfood-23), and the policy a session records (dogfood-24); see
 * client-events.ts.
 */
export {
  ClientChoice,
  ClientChosen,
  GateWaived,
  PolicyRecorded,
  ReviewScoped,
} from "./client-events.ts"

/** The paths an editing attempt deleted (Codex editing, D3). */
export { PathsDeleted } from "./editing-events.ts"

/**
 * A position in a project log: the number of events written so far. An
 * empty log is at 0; the first event is written at 1.
 */
export const LogPosition = Schema.Int.check(
  Schema.isGreaterThanOrEqualTo(0),
).pipe(Schema.brand("LogPosition"))
/** A log position; see {@link LogPosition}. */
export type LogPosition = typeof LogPosition.Type

/** An event with the position it was written at. */
export interface LoggedEvent {
  readonly position: LogPosition
  readonly event: ProjectEvent
}

/**
 * The log moved past the position the writer last read: another writer
 * appended first. Nothing was written; the writer re-reads and decides
 * again (design "Operations", compare-and-append).
 */
export class PositionMoved extends Schema.TaggedError<PositionMoved>()(
  "PositionMoved",
  { expected: LogPosition, actual: LogPosition },
) {}

/** The project log could not be read or written. */
export class ProjectLogError extends Schema.TaggedError<ProjectLogError>()(
  "ProjectLogError",
  { reason: Schema.String },
) {}

/** Another holder has the project's lock (another `run` or command). */
export class LockHeld extends Schema.TaggedError<LockHeld>()("LockHeld", {
  path: Schema.String,
}) {}

/**
 * A project's append-only event log as a capability.
 *
 * The busy-wait contract, which every implementation must meet: each log
 * is opened with a busy timeout, in milliseconds. A write that meets
 * another writer's lock on the same log (in this process or another)
 * waits for it up to that timeout; if the lock is released in time the
 * write goes ahead, and if not it fails with {@link ProjectLogError}
 * whose reason is "project log busy", and writes nothing. An
 * implementation states how it meets this and what its evidence is
 * (dogfood-6f, owner ruling of 2026-11-28).
 */
export interface ProjectLog {
  /**
   * Appends `events` only if the log is still at `expected`, and returns
   * the new position; otherwise fails with {@link PositionMoved} and writes
   * nothing. Under another writer's lock it waits as the log's busy-wait
   * contract says, and fails with {@link ProjectLogError} ("project log
   * busy"), writing nothing, once the busy timeout has passed.
   */
  readonly append: (
    expected: LogPosition,
    events: ReadonlyArray<ProjectEvent>,
  ) => Effect.Effect<LogPosition, PositionMoved | ProjectLogError>
  /** Every event written after `position`, in order. */
  readonly readFrom: (
    position: LogPosition,
  ) => Effect.Effect<ReadonlyArray<LoggedEvent>, ProjectLogError>
}
