// The project log's formats: which format each event needs and the version an
// append raises the log to, apart from store-version.ts because the formats
// are the log's alone and the version decision serves both stores.
import { Array as Arr, Match, Option, Schema } from "effect"
import { KeptAtChange } from "./kept-points.ts"
import { finishedFormat } from "./log-format-finished.ts"
import type { ProjectEvent } from "./project-event.ts"
import type { SnapshotKept } from "./retry-events.ts"
import { CloseKinds } from "./session.ts"
import type { RulingAdded } from "./session-review-events.ts"
import type { ReviewChecked, SessionClosed } from "./session-events.ts"
import {
  coordinatorFormat,
  type LogFormat,
  sessionRecordFormat,
  taskReviewFormat,
  v01Format,
  v02Format,
} from "./log-formats.ts"

/** The format numbers; see log-formats.ts. */
export {
  coordinatorFormat,
  type LogFormat,
  sessionRecordFormat,
  taskReviewFormat,
  v01Format,
  v02Format,
} from "./log-formats.ts"

/**
 * The lowest project log format that holds `event` (design "The log";
 * dogfood-17 owner ruling 1): 2 exactly for the events v0.1.1 does not
 * decode, which are `FindingsRecorded`, a `RulingAdded` without
 * `fromTaskRuling`, `FindingOverruled`, `RoundsGranted`, `SnapshotKept`, the
 * eight events of retry and back-up (`RetryRequested`, `StepRetried`,
 * `RetryIncomplete`, `RetryUnverified`, `BackUpRequested`, `BackedUp`,
 * `BackUpIncomplete`, `BackUpUnverified`), the two rollout events of a review
 * (`ReviewRolloutRecorded`, `ReviewRolloutMissing`) and a `SessionClosed` whose
 * close kind is `unconverged` (v0.2.0 design, "Constraints"; dogfood-7,
 * dogfood-8, dogfood-8b, dogfood-9); 3 for the task review's three events,
 * which v0.2.x does not decode (`TaskReviewIntended`, `TaskReviewLaunched`,
 * `TaskReviewRecorded`), for `TaskRulingAdded`, `TaskReviewChecked` and a
 * `RulingAdded` carrying `fromTaskRuling` (dogfood-18 owner ruling 4); 4 for
 * `StepCostRecorded` (dogfood-20 owner ruling 1) and `LauncherRecorded`
 * (dogfood-21 owner ruling 3); 5 for `ChangeRecorded` and a `SnapshotKept`
 * at `KeptAtChange` (dogfood-22 owner ruling 1), a `SnapshotKept` at any
 * other point staying 2, and for `ClientChosen`, `ReviewScoped` and
 * `GateWaived` (dogfood-23 owner ruling 3) and `PolicyRecorded`
 * (dogfood-24 owner ruling 2), for a `ReviewChecked` with `changes`
 * (dogfood-25 owner ruling 2), one without staying 1, for the five check
 * events (dogfood-26 ruling 2), for a `Finished` whose outcome is
 * `ProtectedPathChanged` (Codex editing, D2), any other staying 1, and
 * for `PathsDeleted` (D3); 1 for every other event.
 * The match names every event tag, so a new event fails to compile until it
 * is classified here; a new value of a closed vocabulary inside an older
 * event needs its own case, as the close kind has.
 */
export const formatNeeded = (event: ProjectEvent): LogFormat =>
  Match.valueTags(event, {
    ...formatOneLogEvents,
    ...formatOneSessionEvents,
    ...formatTwoEvents,
    ...formatThreeEvents,
    ...formatFourEvents,
    ...formatFiveEvents,
  })

/**
 * The format a batch of `events` needs: the highest {@link formatNeeded}
 * among them, 1 for an empty batch.
 */
export const batchFormat = (events: ReadonlyArray<ProjectEvent>): LogFormat =>
  Arr.reduce(Arr.map(events, formatNeeded), formatOne(), higherFormat)

/**
 * The version an append raises a log at `present` to for a batch that
 * needs format `needed` (dogfood-17 owner ruling 1): `needed` when it is
 * at least 2 and above `present`, and none otherwise, so a batch of
 * format 1 leaves a log at 0 or 1 as it is, a v0.2 event never raises a
 * log at 2, and no append lowers a version. `present` is a version this
 * release appends to (0 up to {@link domain/store-version!knownLogVersion}).
 */
export const raisedLogVersion = (
  present: number,
  needed: LogFormat,
): Option.Option<LogFormat> =>
  needed >= v02Format && needed > present ? Option.some(needed) : Option.none()

// From here each table is built as the module loads from the functions
// above it, so the functions stay above the tables.
/** An event v0.1.1 decodes: format 1. */
const formatOne = (): LogFormat => v01Format

/**
 * The step, owner, worktree, queue and hold events v0.1.1 decodes, each
 * format 1, but a `Finished` at format 5 for an outcome no release decodes.
 */
const formatOneLogEvents = {
  Intended: formatOne,
  Launched: formatOne,
  Finished: finishedFormat,
  CommitRecorded: formatOne,
  Approved: formatOne,
  PreApproved: formatOne,
  Waived: formatOne,
  Released: formatOne,
  Adopted: formatOne,
  Reconciled: formatOne,
  ReviewQueued: formatOne,
  Unwound: formatOne,
  TrancheEnded: formatOne,
  LedgerBound: formatOne,
  WorktreeIntended: formatOne,
  WorktreeCreated: formatOne,
  Rebased: formatOne,
  BaseRequested: formatOne,
  UnwindRequested: formatOne,
  RestoreRequested: formatOne,
  RequestCompleted: formatOne,
  HoldCreated: formatOne,
  ProtectedReleased: formatOne,
  WaiverExpired: formatOne,
}

/** An event v0.2.x decodes and v0.1.1 does not: format 2. */
const formatTwo = (): LogFormat => v02Format

/** An event v0.2.x does not decode: format 3. */
const formatThree = (): LogFormat => taskReviewFormat

/**
 * The task review's events, which v0.2.x does not decode (3).
 */
const formatThreeEvents = {
  TaskReviewIntended: formatThree,
  TaskReviewLaunched: formatThree,
  TaskReviewRecorded: formatThree,
  TaskRulingAdded: formatThree,
  TaskReviewChecked: formatThree,
}

/** An event no release before v0.3.0 decodes: format 4. */
const formatFour = (): LogFormat => coordinatorFormat

/** The coordinator's events, which no release before v0.3.0 decodes (4). */
const formatFourEvents = {
  StepCostRecorded: formatFour,
  LauncherRecorded: formatFour,
}

/** An event no build before the shared session record decodes: format 5. */
const formatFive = (): LogFormat => sessionRecordFormat

/**
 * The shared session record's events and client selection's (5): no build
 * before them decodes any of them (dogfood-23 owner ruling 3).
 */
const formatFiveEvents = {
  ChangeRecorded: formatFive,
  CheckIntended: formatFive,
  CheckCommandStarted: formatFive,
  CheckCommandRecorded: formatFive,
  CheckEnded: formatFive,
  CheckWaived: formatFive,
  ClientChosen: formatFive,
  ReviewScoped: formatFive,
  GateWaived: formatFive,
  PolicyRecorded: formatFive,
  PathsDeleted: formatFive,
}

/**
 * A `SnapshotKept` needs format 5 only when its point is `KeptAtChange`, a
 * value no earlier build decodes (dogfood-22 owner ruling 1); at any other
 * point, 2, as before.
 */
const keptFormat = (kept: SnapshotKept): LogFormat =>
  Schema.is(KeptAtChange)(kept.point) ? sessionRecordFormat : v02Format

/**
 * A `SessionClosed` needs format 2 only when its close kind is one v0.1.1
 * does not decode: `unconverged` (dogfood-7). The other kinds need 1.
 */
const closeFormat = (closed: SessionClosed): LogFormat =>
  closed.how === CloseKinds.Unconverged ? v02Format : v01Format

/**
 * A `ReviewChecked` needs format 5 only when it carries `changes`, a field
 * no build before dogfood-25 writes (dogfood-25 owner ruling 2), so a
 * release that knows only formats 1 to 4 refuses the log as newer rather
 * than dropping the field; without it, 1, as before. A development build
 * from before dogfood-25 that already accepts format 5 decodes the event
 * and drops the field; no release reads or writes format 5, so that is
 * not a compatibility case (dogfood-25 owner ruling 16).
 */
const reviewCheckedFormat = (checked: ReviewChecked): LogFormat =>
  Option.isSome(checked.changes) ? sessionRecordFormat : v01Format

/**
 * The session events v0.1.1 decodes, each with the format it needs (1, or 2
 * for a `SessionClosed` whose close kind v0.1.1 does not decode, or 5 for a
 * `ReviewChecked` with `changes`).
 */
const formatOneSessionEvents = {
  SessionOpened: formatOne,
  ReportRecorded: formatOne,
  SnapshotTaken: formatOne,
  HandoffApproved: formatOne,
  HandoffRejected: formatOne,
  ReviewChecked: reviewCheckedFormat,
  StepEndedByOwner: formatOne,
  SessionClosed: closeFormat,
  BriefRecorded: formatOne,
}

/**
 * A `RulingAdded` needs format 3 only when it carries `fromTaskRuling`, a
 * field v0.2.x does not decode (dogfood-18 owner ruling 4); without it,
 * 2, as before, so a session ruling never raises a log at 2.
 */
const rulingFormat = (added: RulingAdded): LogFormat =>
  Option.isSome(added.fromTaskRuling) ? taskReviewFormat : v02Format

/**
 * The events v0.2.x decodes and v0.1.1 does not (2, or 3 for a `RulingAdded`
 * that carries `fromTaskRuling`, or 5 for a `SnapshotKept` at
 * `KeptAtChange`).
 */
const formatTwoEvents = {
  FindingsRecorded: formatTwo,
  RulingAdded: rulingFormat,
  FindingOverruled: formatTwo,
  RoundsGranted: formatTwo,
  SnapshotKept: keptFormat,
  RetryRequested: formatTwo,
  StepRetried: formatTwo,
  RetryIncomplete: formatTwo,
  RetryUnverified: formatTwo,
  BackUpRequested: formatTwo,
  BackedUp: formatTwo,
  BackUpIncomplete: formatTwo,
  BackUpUnverified: formatTwo,
  ReviewRolloutRecorded: formatTwo,
  ReviewRolloutMissing: formatTwo,
}

/** The highest of two formats. */
const higherFormat = (one: LogFormat, other: LogFormat): LogFormat =>
  other > one ? other : one
