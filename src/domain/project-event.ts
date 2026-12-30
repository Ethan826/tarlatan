// The union of every project log event, apart from events.ts because it
// imports each member from its own module.
import { Schema } from "effect"
import {
  Adopted,
  Approved,
  PreApproved,
  ProtectedReleased,
  Reconciled,
  Released,
  Waived,
  WaiverExpired,
} from "./owner-events.ts"
import {
  BackedUp,
  BackUpIncomplete,
  BackUpRequested,
  BackUpUnverified,
  RetryIncomplete,
  RetryRequested,
  RetryUnverified,
  SnapshotKept,
  SnapshotTaken,
  StepRetried,
} from "./retry-events.ts"
import {
  BriefRecorded,
  FindingOverruled,
  FindingOverruledElsewhere,
  FindingsRecorded,
  ReviewRolloutMissing,
  ReviewRolloutRecorded,
  RoundsGranted,
  RulingAdded,
} from "./session-review-events.ts"
import {
  HandoffApproved,
  HandoffRejected,
  ReportRecorded,
  ReviewChecked,
  SessionClosed,
  SessionOpened,
  StepEndedByOwner,
} from "./session-events.ts"
import { ChangeRecorded } from "./change-events.ts"
import {
  CheckCommandRecorded,
  CheckCommandStarted,
  CheckEnded,
  CheckIntended,
  CheckWaived,
} from "./check-events.ts"
import {
  ClientChosen,
  GateWaived,
  PolicyRecorded,
  ReviewScoped,
} from "./client-events.ts"
import { PathsDeleted } from "./editing-events.ts"
import { FindingSettled } from "./settlement-events.ts"
import { LauncherRecorded } from "./launcher.ts"
import { StepCostRecorded } from "./step-cost.ts"
import { CommitRecorded, Finished, Intended, Launched } from "./step-events.ts"
import {
  TaskReviewIntended,
  TaskReviewLaunched,
  TaskReviewRecorded,
} from "./task-review-events.ts"
import { TaskReviewChecked, TaskRulingAdded } from "./task-ruling-events.ts"
import {
  BaseRequested,
  HoldCreated,
  LedgerBound,
  Rebased,
  RequestCompleted,
  RestoreRequested,
  ReviewQueued,
  TrancheEnded,
  Unwound,
  UnwindRequested,
  WorktreeCreated,
  WorktreeIntended,
} from "./worktree-events.ts"

/**
 * The step, owner, worktree, queue and hold events (every v0.1 event
 * but the session's).
 */
const stepAndOwnerEvents = [
  Intended,
  Launched,
  Finished,
  CommitRecorded,
  Approved,
  PreApproved,
  Waived,
  Released,
  Adopted,
  Reconciled,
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
  ProtectedReleased,
  WaiverExpired,
] as const

/**
 * The assisted session's v0.1 events.
 */
const sessionEvents = [
  SessionOpened,
  ReportRecorded,
  SnapshotTaken,
  HandoffApproved,
  HandoffRejected,
  ReviewChecked,
  StepEndedByOwner,
  SessionClosed,
  BriefRecorded,
] as const

/**
 * The session's review, ruling, retry and back-up events (v0.2).
 */
const reviewAndRetryEvents = [
  FindingsRecorded,
  RulingAdded,
  FindingOverruled,
  RoundsGranted,
  SnapshotKept,
  RetryRequested,
  StepRetried,
  RetryIncomplete,
  RetryUnverified,
  BackUpRequested,
  BackedUp,
  BackUpIncomplete,
  BackUpUnverified,
  ReviewRolloutRecorded,
  ReviewRolloutMissing,
] as const

/**
 * The task review's events, its rulings and `session open`'s check
 * (dogfood-17, dogfood-18).
 */
const taskEvents = [
  TaskReviewIntended,
  TaskReviewLaunched,
  TaskReviewRecorded,
  TaskRulingAdded,
  TaskReviewChecked,
] as const

/**
 * The coordinator's events (v0.3.0): a step's or task review's cost
 * (dogfood-20) and the process that runs a launch (dogfood-21).
 */
const coordinatorEvents = [StepCostRecorded, LauncherRecorded] as const

/**
 * The shared session record's events (v0.3.0): a logged hand edit
 * (dogfood-22) and a check's events (dogfood-26).
 */
const sessionRecordEvents = [
  ChangeRecorded,
  CheckIntended,
  CheckCommandStarted,
  CheckCommandRecorded,
  CheckEnded,
  CheckWaived,
] as const

/**
 * Client selection's events (v0.3.0): a departure from the schedule, a
 * review's scope and a waived gate (dogfood-23), and the policy a session
 * records at open (dogfood-24).
 */
const clientSelectionEvents = [
  ClientChosen,
  ReviewScoped,
  GateWaived,
  PolicyRecorded,
] as const

/** Codex editing's event (v0.3.0): the paths an editing attempt deleted. */
const codexEditingEvents = [PathsDeleted] as const

/**
 * The finding ledger's events (v0.4.0): an overrule of a finding outside
 * its review's correction (dogfood-55), and a logged change recorded as a
 * finding's fix (dogfood-56).
 */
const findingLedgerEvents = [FindingOverruledElsewhere, FindingSettled] as const

/**
 * Any project log event: the members of the nine groups above, in the
 * order the log's format grew.
 */
export const ProjectEvent = Schema.Union([
  ...stepAndOwnerEvents,
  ...sessionEvents,
  ...reviewAndRetryEvents,
  ...taskEvents,
  ...coordinatorEvents,
  ...sessionRecordEvents,
  ...clientSelectionEvents,
  ...codexEditingEvents,
  ...findingLedgerEvents,
])
/** Any project log event; see {@link ProjectEvent}. */
export type ProjectEvent = typeof ProjectEvent.Type
