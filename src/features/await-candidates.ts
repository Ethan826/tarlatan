// The operations `tl await` with no op id may choose among (dogfood-21
// owner ruling 7; coordinator plumbing design, section 2): the incomplete
// step attempts of the open session and the incomplete task reviews, each
// with a launcher start recorded. Unknown liveness never makes a
// candidate, so a crashed task review, which no command ends, or one whose
// start was never recorded, cannot block later calls (design, adversarial
// review finding 1). It also decides among them: none is "nothing
// running" with no listing taken, and of those a listing shows alive,
// exactly one is awaited. The open session's attempts, the end records
// and the launchers are indexed by op id in passes over the log that each
// cost one set or map insertion per event at most, so the work grows with
// the log's length, not with its length times its number of operations
// (dogfood-21 correction findings F1, both rounds). The open session's
// attempts are read directly rather than through the session fold, whose
// attempt list is copied for every intent.
import {
  Array as Arr,
  HashMap,
  HashSet,
  Match,
  Option,
  Result,
  Schema,
} from "effect"
import { AwaitAmbiguous, AwaitNothingRunning } from "../domain/await.ts"
import type { AwaitedOperation } from "../domain/await-operation.ts"
import type { OpId } from "../domain/ids.ts"
import {
  LauncherRecorded,
  type RecordedLauncher,
  type TimedProcess,
} from "../domain/launcher.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import { StepEndedByOwner } from "../domain/session-events.ts"
import { Finished } from "../domain/step-events.ts"
import { TaskReviewRecorded } from "../domain/task-review-events.ts"
import {
  launcherWithStart,
  type OpEvent,
  operationsIn,
  opIdOf,
} from "./await-operation.ts"
import { launcherAlive } from "./launcher-liveness.ts"

/**
 * An operation that may be waited on with no op id given, with its
 * recorded launcher.
 */
export interface AwaitCandidate {
  readonly operation: AwaitedOperation
  readonly launcher: RecordedLauncher
}

/**
 * The operations `await` with no op id may choose among, in log order
 * (ruling 7): the open session's step attempts with no `Finished` and no
 * `StepEndedByOwner`, and the task reviews with no `TaskReviewRecorded`,
 * each only with a launcher start recorded. An attempt of an earlier
 * session never counts, even under a reused tranche id.
 */
export const awaitCandidates = (
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<AwaitCandidate> => {
  const index = indexOf(events)
  const incomplete = Arr.filter(operationsIn(events), (operation) =>
    isIncomplete(index, operation),
  )
  return Arr.getSomes(
    Arr.map(incomplete, (operation) => candidateOf(index, operation)),
  )
}

/**
 * The candidates of `events` to check in a listing, or
 * `AwaitNothingRunning` when there is none, so no listing is taken.
 */
export const candidatesToCheck = (
  events: ReadonlyArray<ProjectEvent>,
): Result.Result<ReadonlyArray<AwaitCandidate>, AwaitNothingRunning> => {
  const candidates = awaitCandidates(events)
  return Arr.isReadonlyArrayEmpty(candidates)
    ? Result.fail(new AwaitNothingRunning())
    : Result.succeed(candidates)
}

/**
 * The one candidate `rows` show alive: none is `AwaitNothingRunning`,
 * several are `AwaitAmbiguous` with their op ids in log order (ruling 7).
 */
export const chosenCandidate = (
  candidates: ReadonlyArray<AwaitCandidate>,
  rows: ReadonlyArray<TimedProcess>,
): Result.Result<AwaitCandidate, AwaitNothingRunning | AwaitAmbiguous> => {
  const alive = Arr.filter(candidates, (candidate) =>
    launcherAlive(candidate.launcher, rows),
  )
  return Arr.length(alive) > 1
    ? Result.fail(ambiguous(alive))
    : Result.fromOption(Arr.head(alive), () => new AwaitNothingRunning())
}

/**
 * What one pass over the log tells of each op id: the open session's
 * attempts, the op ids with each kind of end, and each op id's first
 * launcher record.
 */
interface LogIndex {
  readonly open: HashSet.HashSet<OpId>
  readonly finished: HashSet.HashSet<OpId>
  readonly endedByOwner: HashSet.HashSet<OpId>
  readonly reviewed: HashSet.HashSet<OpId>
  readonly launchers: HashMap.HashMap<OpId, LauncherRecorded>
}

/** The index of `events`. */
const indexOf = (events: ReadonlyArray<ProjectEvent>): LogIndex => ({
  open: openAttemptIds(events),
  finished: opIdsOf(events, Finished),
  endedByOwner: opIdsOf(events, StepEndedByOwner),
  reviewed: opIdsOf(events, TaskReviewRecorded),
  launchers: firstLaunchers(events),
})

/** The op ids of the events of class `member`. */
const opIdsOf = <A extends OpEvent, I>(
  events: ReadonlyArray<ProjectEvent>,
  member: Schema.Codec<A, I>,
): HashSet.HashSet<OpId> =>
  HashSet.fromIterable(
    Arr.map(Arr.filter(events, Schema.is(member)), eventOpId),
  )

/** An event's op id. */
const eventOpId = (event: OpEvent): OpId => event.opId

/**
 * Each op id's first `LauncherRecorded`: the records go in in reverse, so
 * an earlier record of an op id replaces a later one and a later one never
 * counts, as `recordedLauncherOf` reads it.
 */
const firstLaunchers = (
  events: ReadonlyArray<ProjectEvent>,
): HashMap.HashMap<OpId, LauncherRecorded> =>
  HashMap.fromIterable(
    Arr.map(
      Arr.reverse(Arr.filter(events, Schema.is(LauncherRecorded))),
      launcherEntry,
    ),
  )

/** A launcher record keyed by its op id. */
const launcherEntry = (
  record: LauncherRecorded,
): readonly [OpId, LauncherRecorded] => [record.opId, record]

/** The failure for several candidates alive, their op ids in log order. */
const ambiguous = (alive: ReadonlyArray<AwaitCandidate>) =>
  new AwaitAmbiguous({ opIds: Arr.map(alive, candidateOpId) })

/** A candidate's op id. */
const candidateOpId = (candidate: AwaitCandidate) => opIdOf(candidate.operation)

/**
 * The session open at a point of the log and the op ids of the attempts
 * intended in it so far; no session is open before the first
 * `SessionOpened` or after the open one's `SessionClosed`.
 */
interface OpenAttempts {
  readonly sessionId: Option.Option<string>
  readonly opIds: HashSet.HashSet<OpId>
}

/** No session open, no attempt. */
const noneOpen: OpenAttempts = {
  sessionId: Option.none(),
  opIds: HashSet.empty(),
}

/**
 * The op ids of the open session's attempts, read in one pass as the
 * session fold reads them (session.ts): a `SessionOpened` starts a fresh
 * session, a `SessionClosed` naming the open one ends it, and an
 * `Intended` written while a session is open is one of its attempts. Each
 * event costs one persistent-set insertion at most, so the pass grows with
 * the log's length (dogfood-21 correction 2, finding F1).
 */
const openAttemptIds = (
  events: ReadonlyArray<ProjectEvent>,
): HashSet.HashSet<OpId> =>
  Arr.reduce(events, noneOpen, openAttemptsAfter).opIds

/** The open session's attempts after one more event. */
const openAttemptsAfter = (
  open: OpenAttempts,
  event: ProjectEvent,
): OpenAttempts =>
  Match.value(event).pipe(
    Match.tag("SessionOpened", (opened) => ({
      sessionId: Option.some(opened.sessionId),
      opIds: HashSet.empty<OpId>(),
    })),
    Match.tag("SessionClosed", (closed) =>
      namesOpen(open, closed.sessionId) ? noneOpen : open,
    ),
    Match.tag("Intended", (intended) => withIntended(open, intended.opId)),
    Match.orElse(() => open),
  )

/** Whether `sessionId` names the open session. */
const namesOpen = (open: OpenAttempts, sessionId: string): boolean =>
  Option.contains(open.sessionId, sessionId)

/** Adds an attempt's op id when a session is open; otherwise no change. */
const withIntended = (open: OpenAttempts, opId: OpId): OpenAttempts =>
  Option.isSome(open.sessionId)
    ? { ...open, opIds: HashSet.add(open.opIds, opId) }
    : open

/**
 * Whether an operation may be a candidate: an open-session attempt with no
 * `Finished` and no owner's end, or a task review with no record.
 */
const isIncomplete = (index: LogIndex, operation: AwaitedOperation): boolean =>
  Match.valueTags(operation, {
    AwaitedStep: (step) => stepIncomplete(index, step.intended.opId),
    AwaitedTaskReview: (review) =>
      !HashSet.has(index.reviewed, review.intended.opId),
  })

/** Whether a step is an open-session attempt with no end of either kind. */
const stepIncomplete = (index: LogIndex, opId: OpId): boolean =>
  HashSet.has(index.open, opId) &&
  !HashSet.has(index.finished, opId) &&
  !HashSet.has(index.endedByOwner, opId)

/** An incomplete operation as a candidate, when its launcher start is known. */
const candidateOf = (
  index: LogIndex,
  operation: AwaitedOperation,
): Option.Option<AwaitCandidate> =>
  Option.map(
    Option.flatMap(
      HashMap.get(index.launchers, opIdOf(operation)),
      launcherWithStart,
    ),
    (launcher) => ({ operation, launcher }),
  )
