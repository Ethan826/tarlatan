// What `tl await` reads from one snapshot of the log (dogfood-21 owner
// rulings 7 and 8; coordinator plumbing design, section 2): the operation
// an op id names, its launcher and whether it can be waited on, and the
// commands that settle an operation
// whose launcher is gone. Every match is by op id, so another operation's
// record never counts. Its end is read in await-end.ts and the candidates
// of an `await` with no op id in await-candidates.ts.
import { Array as Arr, Match, Option, Result, Schema } from "effect"
import { AwaitLauncherUnknown } from "../domain/await.ts"
import {
  AwaitedStep,
  AwaitedTaskReview,
  type AwaitedOperation,
} from "../domain/await-operation.ts"
import type { OpId } from "../domain/ids.ts"
import { LauncherRecorded, type RecordedLauncher } from "../domain/launcher.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import { Intended } from "../domain/step-events.ts"
import { TaskReviewIntended } from "../domain/task-review-events.ts"

/** An event that names an operation by its op id, as `firstOf` reads one. */
export interface OpEvent {
  readonly opId: OpId
}

/**
 * The operation `opId` names: the first `Intended` or `TaskReviewIntended`
 * with that op id, or none when no intent has it (an id on another event
 * only, such as an orphan `Launched`, names nothing).
 */
export const operationNamed = (
  events: ReadonlyArray<ProjectEvent>,
  opId: OpId,
): Option.Option<AwaitedOperation> =>
  Arr.findFirst(operationsIn(events), (operation) => hasOpId(operation, opId))

/**
 * The launcher of `opId` with its recorded start: the first
 * `LauncherRecorded` of the op id, none when there is none or it holds no
 * `startedAt`.
 */
export const recordedLauncherOf = (
  events: ReadonlyArray<ProjectEvent>,
  opId: OpId,
): Option.Option<RecordedLauncher> =>
  Option.flatMap(firstOf(events, LauncherRecorded, opId), launcherWithStart)

/**
 * The launcher an `await <opId>` checks (ruling 7): the recorded one with
 * its start; none when there is none and `--timeout` was given, so the
 * wait takes no listing; and `AwaitLauncherUnknown` when there is none
 * and no timeout, since the wait could then last forever.
 */
export const checkedLauncher = (
  events: ReadonlyArray<ProjectEvent>,
  opId: OpId,
  timeoutSeconds: Option.Option<number>,
): Result.Result<Option.Option<RecordedLauncher>, AwaitLauncherUnknown> => {
  const launcher = recordedLauncherOf(events, opId)
  return Option.isNone(launcher) && Option.isNone(timeoutSeconds)
    ? Result.fail(new AwaitLauncherUnknown({ opId }))
    : Result.succeed(launcher)
}

/**
 * Writes one recorded value as one word of a command the coordinator
 * copies into a shell, such as Format's `shellWord`.
 */
export type ShellWord = (text: string) => string

/**
 * The commands that settle an operation whose launcher is gone with no
 * end: `status` and `step-ended` for a step, `task status` for a task
 * review. Each recorded value is written by `word`, so a task path with a
 * space reaches the command as one argument (dogfood-21 review finding).
 */
export const settlingCommands = (
  operation: AwaitedOperation,
  word: ShellWord,
): ReadonlyArray<string> =>
  Match.valueTags(operation, {
    AwaitedStep: (step) => stepCommands(step.intended, word),
    AwaitedTaskReview: (review) => taskReviewCommands(review.intended, word),
  })

/** The op id of an awaited operation. */
export const opIdOf = (operation: AwaitedOperation): OpId =>
  operation.intended.opId

/** The operations of `events`: each intent, in log order. */
export const operationsIn = (
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<AwaitedOperation> => Arr.getSomes(Arr.map(events, operationOf))

/**
 * The first event of class `member` whose op id is `opId`, or none; a
 * later one with the same op id never counts.
 */
export const firstOf = <A extends OpEvent, I>(
  events: ReadonlyArray<ProjectEvent>,
  member: Schema.Codec<A, I>,
  opId: OpId,
): Option.Option<A> =>
  Arr.findFirst(Arr.filter(events, Schema.is(member)), withOpId(opId))

/** A launcher record as a recorded launcher, when it holds a start. */
export const launcherWithStart = (
  record: LauncherRecorded,
): Option.Option<RecordedLauncher> =>
  Option.map(record.startedAt, (startedAt) => ({
    pid: record.pid,
    startedAt,
  }))

/** `status`, then the `step-ended` that records the step's end. */
const stepCommands = (intended: Intended, word: ShellWord) => [
  "tl status",
  `tl step-ended ${word(intended.opId)} --grant ${word(intended.grantId)}`,
]

/** The `task status` of the task review's recorded task path. */
const taskReviewCommands = (intended: TaskReviewIntended, word: ShellWord) => [
  `tl task status ${word(intended.taskPath)}`,
]

/** An event as an operation, when it is an intent. */
const operationOf = (event: ProjectEvent): Option.Option<AwaitedOperation> =>
  Option.orElse(stepOf(event), () => taskReviewOf(event))

/** An event as a step attempt, when it is an `Intended`. */
const stepOf = (event: ProjectEvent): Option.Option<AwaitedOperation> =>
  Option.map(Option.liftPredicate(event, Schema.is(Intended)), stepFrom)

/** An event as a task review, when it is a `TaskReviewIntended`. */
const taskReviewOf = (event: ProjectEvent): Option.Option<AwaitedOperation> =>
  Option.map(
    Option.liftPredicate(event, Schema.is(TaskReviewIntended)),
    reviewFrom,
  )

/** The step attempt an `Intended` names. */
const stepFrom = (intended: Intended) => new AwaitedStep({ intended })

/** The task review a `TaskReviewIntended` names. */
const reviewFrom = (intended: TaskReviewIntended) =>
  new AwaitedTaskReview({ intended })

/** Whether an operation has op id `opId`. */
const hasOpId = (operation: AwaitedOperation, opId: OpId): boolean =>
  opIdOf(operation) === opId

/** Whether an event has op id `opId`. */
const withOpId =
  (opId: OpId) =>
  (event: OpEvent): boolean =>
    event.opId === opId
