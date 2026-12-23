// What `session open` decides about its task's review and rulings, and
// what `--settles` may name (dogfood-18 owner rulings 1, 2, 4 and 13;
// design "The commands"). A task path's reviews and rulings are found with
// letter case folded; a review counts only when it is usable
// (`usableTaskReview`) and of the path itself, never another path with the
// same bytes; a finding is named by its qualified id. Pure; Program reads
// the log and the task file and passes in what it found.
import type { Client } from "../domain/clients.ts"
import { Array as Arr, Option, Result, Schema } from "effect"
import {
  type RulingAdded,
  TaskReviewChecked,
  TaskReviewRecorded,
  type TaskRulingAdded,
} from "../domain/events.ts"
import { type ProjectEvent } from "../domain/project-event.ts"
import { qualifiedFindingId } from "../domain/findings.ts"
import type { Revision } from "../domain/ids.ts"
import type { SessionId, Sha256 } from "../domain/session.ts"
import {
  type SettledFinding,
  TaskFindingNotRecorded,
  TaskNotReviewed,
} from "../domain/task-rulings.ts"
import {
  copiedRulings,
  rulingsInForce,
  settledByRulings,
  taskRulingsOfPath,
} from "./task-rulings.ts"
import {
  reviewsOfPath,
  type TaskReviewEntry,
  taskReviewsIn,
  usableTaskReview,
} from "./task-review-log.ts"

/** A task review with its record: what a check or a `--settles` reads of it. */
export interface RecordedTaskReview {
  readonly entry: TaskReviewEntry
  readonly recorded: TaskReviewRecorded
}

/** What `session open` checks its task against. */
export interface TaskCheckInput {
  readonly sessionId: SessionId
  /** The task path, resolved, as session open read it. */
  readonly taskPath: string
  /** The digest of the bytes session open read, which it publishes. */
  readonly taskSha256: Sha256
  /** The HEAD the session opens on. */
  readonly headNow: Revision
  /** The configuration's `taskReview.required`. */
  readonly required: boolean
}

/**
 * What `session open` appends for its task (dogfood-18 owner ruling 4):
 * the copies of the task rulings in force, and the check when one is
 * recorded.
 */
export interface TaskCheckOutcome {
  readonly copies: ReadonlyArray<RulingAdded>
  readonly check: Option.Option<TaskReviewChecked>
  readonly client: Option.Option<Client>
}

/**
 * Every recorded task review of `taskPath` in `events`, at any digest, in
 * the order their records were appended (not their intents'), each with
 * its intent; an intent with no record is left out.
 */
export const recordedReviewsOfPath = (
  events: ReadonlyArray<ProjectEvent>,
  taskPath: string,
): ReadonlyArray<RecordedTaskReview> => {
  const entries = reviewsOfPath(taskReviewsIn(events), taskPath)
  const reviewOf = (recorded: TaskReviewRecorded) =>
    Option.map(
      Arr.findFirst(entries, (entry) => entry.intended.opId === recorded.opId),
      (entry): RecordedTaskReview => ({ entry, recorded }),
    )
  return Arr.getSomes(
    Arr.map(Arr.filter(events, Schema.is(TaskReviewRecorded)), reviewOf),
  )
}

/**
 * Whether every finding in `settled` is a decoded finding of a recorded,
 * usable task review of `taskPath`, at any digest (dogfood-18 owner ruling
 * 1); `TaskFindingNotRecorded` for the first that is not, including a
 * review of another path with the same finding id, an intent with no
 * record, and a session review's op id.
 */
export const settledRecorded = (
  events: ReadonlyArray<ProjectEvent>,
  taskPath: string,
  settled: ReadonlyArray<SettledFinding>,
): Result.Result<void, TaskFindingNotRecorded> => {
  const reviews = recordedReviewsOfPath(events, taskPath)
  const recordedFinding = (finding: SettledFinding) =>
    Arr.some(
      reviews,
      (review) =>
        review.recorded.opId === finding.reviewOpId &&
        usableTaskReview(review.recorded) &&
        Option.exists(review.recorded.findings, (findings) =>
          Arr.some(findings, (each) => each.id === finding.findingId),
        ),
    )
  return Option.match(
    Arr.findFirst(settled, (finding) => !recordedFinding(finding)),
    {
      onNone: () => Result.void,
      onSome: (finding) =>
        Result.fail(new TaskFindingNotRecorded({ taskPath, ...finding })),
    },
  )
}

/**
 * The latest usable task review of `taskPath` at `taskSha256` (dogfood-18
 * owner ruling 4): of the path's recorded reviews whose copy had that
 * digest and that are usable, the one recorded last; none when there is
 * none. An incomplete or unusable review never counts, nor one of another
 * path with the same bytes.
 */
export const latestUsableReview = (
  events: ReadonlyArray<ProjectEvent>,
  taskPath: string,
  taskSha256: Sha256,
): Option.Option<RecordedTaskReview> =>
  Arr.findLast(
    recordedReviewsOfPath(events, taskPath),
    (review) =>
      review.entry.intended.taskSha256 === taskSha256 &&
      usableTaskReview(review.recorded),
  )

/**
 * What `session open` appends for its task (dogfood-18 owner ruling 4):
 * the task rulings in force copied as session rulings, and
 * `TaskReviewChecked` only when the path has a task review, complete or
 * not, or a task ruling, or a review is required; none otherwise, so the
 * open batch is exactly as before. Fails with `TaskNotReviewed` when a
 * review is required and none is usable at the digest; a usable review
 * with unsettled findings, or recorded at another HEAD, satisfies it.
 */
export const taskReviewCheck = (
  events: ReadonlyArray<ProjectEvent>,
  input: TaskCheckInput,
): Result.Result<TaskCheckOutcome, TaskNotReviewed> => {
  const inForce = rulingsInForce(taskRulingsOfPath(events, input.taskPath))
  const review = latestUsableReview(events, input.taskPath, input.taskSha256)
  const hasHistory =
    Arr.isReadonlyArrayNonEmpty(
      reviewsOfPath(taskReviewsIn(events), input.taskPath),
    ) || Arr.isReadonlyArrayNonEmpty(taskRulingsOfPath(events, input.taskPath))
  const check = checkOf(input, review, inForce)
  const outcome: TaskCheckOutcome = {
    client: Option.map(review, (found) => found.entry.intended.client),
    copies: copiedRulings(inForce, input.sessionId),
    check: hasHistory || input.required ? Option.some(check) : Option.none(),
  }
  return input.required && Option.isNone(review)
    ? Result.fail(
        new TaskNotReviewed({
          taskPath: input.taskPath,
          taskSha256: input.taskSha256,
        }),
      )
    : Result.succeed(outcome)
}

/**
 * The `TaskReviewChecked` fact for `input`: the usable `review` if any, and
 * the findings of it that no ruling in `inForce` settles.
 */
const checkOf = (
  input: TaskCheckInput,
  review: Option.Option<RecordedTaskReview>,
  inForce: ReadonlyArray<TaskRulingAdded>,
): TaskReviewChecked =>
  new TaskReviewChecked({
    sessionId: input.sessionId,
    taskPath: input.taskPath,
    taskSha256: input.taskSha256,
    review: Option.map(review, (found) => ({
      opId: found.recorded.opId,
      headRevision: found.entry.intended.headRevision,
      outcome: found.recorded.outcome,
    })),
    headNow: input.headNow,
    required: input.required,
    unsettled: Option.getOrElse(
      Option.map(review, (found) => unsettledOf(found, inForce)),
      () => Arr.empty(),
    ),
  })

/**
 * The qualified ids of `review`'s findings that no ruling in `inForce`
 * settles (dogfood-18 owner ruling 2): matched by qualified id, so a
 * ruling settling another review's finding of the same bare id, or one
 * that names the finding only in its text, leaves it unsettled.
 */
const unsettledOf = (
  review: RecordedTaskReview,
  inForce: ReadonlyArray<TaskRulingAdded>,
): ReadonlyArray<string> => {
  const settled = settledByRulings(inForce)
  const qualified = Arr.map(
    Option.getOrElse(review.recorded.findings, () => Arr.empty()),
    (finding) => qualifiedFindingId(review.recorded.opId, finding.id),
  )
  return Arr.filter(qualified, (id) => !Arr.contains(settled, id))
}
