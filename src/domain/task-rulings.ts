// Task rulings and the task-review setting (dogfood-18 owner rulings 1, 4,
// 5 and 11; design "The commands", "Configuration"): what `task ruling
// add` refuses with, the reference `--settles` takes, a task ruling as
// `task status` shows it, the refusal `session open` gives when a review
// is required and missing, and the configuration's `taskReview`. Features
// decides each refusal; Program and the facade raise and print them.
import { Option, Schema, String } from "effect"
import { Client, Clients } from "./clients.ts"
import { findingReference } from "./findings.ts"
import { OpId, TaskRulingId } from "./ids.ts"
import { Sha256 } from "./session.ts"

const nonEmpty = Schema.String.check(Schema.isNonEmpty())

/**
 * The task-review setting of the configuration (dogfood-18 owner ruling
 * 5; design ruling 1): the task reviewer's client, and whether
 * `session open` requires a usable review at the
 * task's digest. Not bound in the target binding (design ruling 2).
 */
export const TaskReviewSetting = Schema.Struct({
  client: Client,
  required: Schema.Boolean,
})
/** The task-review setting; see {@link TaskReviewSetting}. */
export type TaskReviewSetting = typeof TaskReviewSetting.Type

/**
 * One finding a task ruling settles, as `--settles <opId>:<findingId>`
 * names it (dogfood-18 owner ruling 1): the task review's operation and
 * the finding's id, which is never empty and may itself hold `:`.
 */
export const SettledFinding = Schema.Struct({
  reviewOpId: OpId,
  findingId: nonEmpty,
})
/** A finding a task ruling settles; see {@link SettledFinding}. */
export type SettledFinding = typeof SettledFinding.Type

/**
 * `--supersedes` names `rulingId`, which no task ruling of the task path
 * `taskPath` has (dogfood-18 owner ruling 1); a ruling of another path
 * does not count. Nothing was appended.
 */
export class TaskRulingUnknown extends Schema.TaggedError<TaskRulingUnknown>()(
  "TaskRulingUnknown",
  {
    taskPath: Schema.String,
    rulingId: TaskRulingId,
  },
) {}

/**
 * The configuration sets `taskReview.required` and the task file at
 * `taskPath` has no usable task review at its digest `taskSha256`
 * (dogfood-18 owner rulings 4 and 14). `session open` published no task
 * copy, kept no ref and appended nothing.
 */
export class TaskNotReviewed extends Schema.TaggedError<TaskNotReviewed>()(
  "TaskNotReviewed",
  {
    taskPath: Schema.String,
    taskSha256: Sha256,
  },
) {}

/**
 * One task ruling as `task status` shows it (dogfood-18 owner ruling 11):
 * its id, the digest the task file had when it was made, the later ruling
 * that superseded it or none when it is in force, the qualified ids it
 * settles, and its text exactly as recorded.
 */
export class TaskRulingShown extends Schema.TaggedClass<TaskRulingShown>()(
  "TaskRulingShown",
  {
    rulingId: TaskRulingId,
    taskSha256: Sha256,
    supersededBy: Schema.Option(TaskRulingId),
    settles: Schema.Array(Schema.String),
    text: Schema.String,
  },
) {}

const rulingSupersededAlreadyClass =
  Schema.TaggedError<TaskRulingSupersededAlready>()
/**
 * `--supersedes` names `rulingId` of the task path `taskPath`, which the
 * later ruling `supersededBy` already superseded (dogfood-18 owner ruling
 * 1): a ruling is superseded once. Nothing was appended.
 */
export class TaskRulingSupersededAlready extends rulingSupersededAlreadyClass(
  "TaskRulingSupersededAlready",
  {
    taskPath: Schema.String,
    rulingId: TaskRulingId,
    supersededBy: TaskRulingId,
  },
) {}

const taskFindingNotRecordedClass = Schema.TaggedError<TaskFindingNotRecorded>()
/**
 * `--settles` names finding `findingId` of review `reviewOpId`, which is
 * not a decoded finding of a recorded task review of the task path
 * `taskPath` (dogfood-18 owner ruling 1): no `TaskReviewRecorded` of the
 * path has that op id, at any digest, or the review recorded no such
 * finding. Nothing was appended.
 */
export class TaskFindingNotRecorded extends taskFindingNotRecordedClass(
  "TaskFindingNotRecorded",
  {
    taskPath: Schema.String,
    reviewOpId: OpId,
    findingId: Schema.String,
  },
) {}

/**
 * The setting when the configuration names no `taskReview`: Codex, and no
 * review required.
 */
export const defaultTaskReviewSetting: TaskReviewSetting = {
  client: Clients.Codex,
  required: false,
}

/** Chooses the explicit task reviewer, else the configured default. */
export const taskReviewerOf = (
  setting: TaskReviewSetting,
  client?: Client,
): Client =>
  Option.getOrElse(Option.fromNullishOr(client), () => setting.client)

/**
 * Reads `word` as a `--settles` reference (dogfood-18 owner ruling 1):
 * split at its first `:`, the part before an `OpId` and the rest a
 * non-empty finding id, so `op-1:R2:F1` names `R2:F1` of review `op-1`.
 * None for a bare id such as `F2`, a word with no `:`, a part before the
 * first `:` that is not an op id, and an empty finding id (`op-1:`).
 */
export const settledFindingOf = (
  word: string,
): Option.Option<SettledFinding> => {
  const reference = findingReference(word)
  const named = (reviewOpId: OpId): Option.Option<SettledFinding> =>
    String.isNonEmpty(reference.findingId)
      ? Option.some({ reviewOpId, findingId: reference.findingId })
      : Option.none()
  return Option.flatMap(reference.reviewOpId, named)
}
