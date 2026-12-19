// What `task status` reports: the files a task review published, each review
// as shown, and the report, apart from task-review.ts because status is a
// read-only view of the records.
import { Client } from "./clients.ts"
import { Schema } from "effect"
import { OpId, Revision } from "./ids.ts"
import { StepOutcome } from "./outcomes.ts"
import { Sha256 } from "./session.ts"
import { ShownCost } from "./step-cost-totals.ts"
import { ReviewedWorktree, TaskReviewRollout } from "./task-review-events.ts"
import { TaskRulingShown } from "./task-rulings.ts"

/**
 * One file a task review published, and whether it is there with its recorded
 * SHA-256.
 */
export const FileIntegrity = Schema.Struct({
  path: Schema.String,
  intact: Schema.Boolean,
})
/** One file's integrity; see {@link FileIntegrity}. */
export type FileIntegrity = typeof FileIntegrity.Type

/**
 * A task review with its record: its operation, the copy it reviewed,
 * the revision checked during the worktree observation and whether the
 * worktree then held that revision alone or it plus uncommitted changes
 * (owner ruling R4, F3), as `TaskReviewIntended` records them; not a
 * record of the HEAD the reviewer read, since the reviewer launches on the
 * live worktree. Then its outcome and whether that outcome is usable for a
 * reviewer (`Success` or `ChangesRequested`), how many findings it recorded
 * (none when it recorded no findings), its rollout record, and each of its
 * files with its integrity: the task copy, each include copy, the brief, the
 * raw output, the handoff, the final message, and the
 * rollout copy when one was recorded. Last, its `cost`: the review's
 * recorded `StepCostRecorded` value, or `CostUnrecorded` for a review
 * recorded before this release (dogfood-20 owner ruling 7).
 */
export class TaskReviewDone extends Schema.TaggedClass<TaskReviewDone>()(
  "TaskReviewDone",
  {
    opId: OpId,
    client: Client,
    taskCopy: Schema.String,
    headRevision: Revision,
    worktree: ReviewedWorktree,
    outcome: StepOutcome,
    usable: Schema.Boolean,
    findings: Schema.Option(Schema.Int),
    rollout: TaskReviewRollout,
    files: Schema.Array(FileIntegrity),
    cost: ShownCost,
  },
) {}

/**
 * The process group a task review's reviewer led, and its start time when `ps`
 * gave one.
 */
export const TaskReviewGroup = Schema.Struct({
  pgid: Schema.Int,
  leaderStartedAt: Schema.Option(Schema.String),
})
/** A task review's process group; see {@link TaskReviewGroup}. */
export type TaskReviewGroup = typeof TaskReviewGroup.Type
/** One task review as shown; see {@link TaskReviewShown}. */
export type TaskReviewShown = typeof TaskReviewShown.Type
/** The reviews of one digest; see {@link TaskDigestReviews}. */
export type TaskDigestReviews = typeof TaskDigestReviews.Type

/** The task path holds a regular file whose bytes have `sha256`. */
export class TaskFilePresent extends Schema.TaggedClass<TaskFilePresent>()(
  "TaskFilePresent",
  { sha256: Sha256 },
) {}

/**
 * No regular file is at the task path: it was moved or deleted, or something
 * else is there.
 */
export class TaskFileAbsent extends Schema.TaggedClass<TaskFileAbsent>()(
  "TaskFileAbsent",
  {},
) {}

/** What is at the task path now; see the members. */
export const TaskFileNow = Schema.Union([TaskFilePresent, TaskFileAbsent])
/** What is at the task path now; see {@link TaskFileNow}. */
export type TaskFileNow = typeof TaskFileNow.Type
/** What `task status` reports; see {@link TaskStatusOutcome}. */
export type TaskStatusOutcome = typeof TaskStatusOutcome.Type

const taskReviewIncompleteClass = Schema.TaggedClass<TaskReviewIncomplete>()
/**
 * A task review intended and never recorded (design review M3): it
 * crashed, was interrupted, or still runs. `group` is its reviewer's
 * process group when the launch was recorded, none otherwise, since the
 * reviewer is started before its launch is recorded; `headRevision` and
 * `worktree` are what its intent recorded of the worktree; `files` are the
 * copies and the brief published before the intent. Its `cost` is
 * `CostUnrecorded`, since a cost is recorded only with the review's record
 * (dogfood-20 owner ruling 7).
 */
export class TaskReviewIncomplete extends taskReviewIncompleteClass(
  "TaskReviewIncomplete",
  {
    opId: OpId,
    client: Client,
    taskCopy: Schema.String,
    headRevision: Revision,
    worktree: ReviewedWorktree,
    group: Schema.Option(TaskReviewGroup),
    files: Schema.Array(FileIntegrity),
    cost: ShownCost,
  },
) {}

/** One task review as `task status` shows it; see the members. */
export const TaskReviewShown = Schema.Union([
  TaskReviewDone,
  TaskReviewIncomplete,
])

/**
 * The reviews of one digest of the task path's bytes: the digest, whether
 * it is the current file's, the reviews recorded against it in log order,
 * and every other recorded task path whose copy had the same digest
 * (design review M8).
 */
export const TaskDigestReviews = Schema.Struct({
  sha256: Sha256,
  current: Schema.Boolean,
  reviews: Schema.Array(TaskReviewShown),
  samePaths: Schema.Array(Schema.String),
})

/**
 * What `task status <task file>` reports (owner ruling 5): the path,
 * absolute with every link resolved, what is there now, and the reviews
 * of each digest recorded for it, the current digest first (shown even
 * with no review), then every earlier one in the order the log first
 * recorded it; then the path's task rulings in id order, each with its
 * digest, whether it is in force and what it settles (dogfood-18 owner
 * ruling 11). A missing file shows its whole history.
 */
export class TaskStatusReport extends Schema.TaggedClass<TaskStatusReport>()(
  "TaskStatusReport",
  {
    taskPath: Schema.String,
    now: TaskFileNow,
    digests: Schema.Array(TaskDigestReviews),
    rulings: Schema.Array(TaskRulingShown),
  },
) {}

const taskStatusStateMissingClass = Schema.TaggedClass<TaskStatusStateMissing>()
/**
 * The state directory has no project log, so no review is recorded: the
 * directory and the log looked for, and the report on an empty history,
 * which still names the task path, resolved, and what is there now, its
 * digest or that it is absent (correction 2, finding F4).
 */
export class TaskStatusStateMissing extends taskStatusStateMissingClass(
  "TaskStatusStateMissing",
  {
    stateDir: Schema.String,
    logPath: Schema.String,
    report: TaskStatusReport,
  },
) {}

/** What `task status` reports; see the members. */
export const TaskStatusOutcome = Schema.Union([
  TaskStatusReport,
  TaskStatusStateMissing,
])
