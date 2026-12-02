// What a task review refuses with and what `tl task status` reports
// (dogfood-17 owner rulings 3 and 5). A task review refuses, before it
// publishes or appends anything, a task or include path that is not a
// regular file, a brief too long for one argument, and a brief holding a
// NUL, which no argument can carry. `task status`
// reports, for a task path, every review recorded against each digest the
// path's bytes had, the current digest first: complete reviews with their
// outcome, whether it is usable, their files and whether each is intact,
// incomplete ones with their process group, and the other recorded paths
// whose bytes had the same digest. Program builds it, Features decides
// it, Format renders it as text, and `--json` encodes it through this
// schema.
import { Schema } from "effect"
import { OpId, Revision } from "./ids.ts"
import { StepOutcome } from "./outcomes.ts"
import { Sha256 } from "./session.ts"
import { ReviewedWorktree, TaskReviewRollout } from "./task-review-events.ts"

/**
 * The longest brief a task review launches with, in bytes of UTF-8: Linux
 * limits one argument, the brief included, to `MAX_ARG_STRLEN`, 32 pages
 * of 4 KiB, 131072 bytes, which counts the terminating NUL (design review
 * I8). The brief is one argument of Codex's argv, so it may hold at most
 * 131071 bytes.
 */
export const maxBriefBytes = 131_071

/**
 * A path a task review names, the task or an include, resolved to
 * `path`, is not a regular file: nothing is there, or a directory, a
 * FIFO, a socket or a device is (owner ruling 3, step 1). Nothing was
 * read, published or appended.
 */
export class NotARegularFile extends Schema.TaggedError<NotARegularFile>()("NotARegularFile", {
  path: Schema.String,
}) {}

/**
 * The task review's brief is `bytes` long in UTF-8, more than the
 * `limit` ({@link maxBriefBytes}) one argument may hold (owner ruling 3,
 * step 4). Nothing was published or appended.
 */
export class TaskReviewBriefTooLarge extends Schema.TaggedError<TaskReviewBriefTooLarge>()(
  "TaskReviewBriefTooLarge",
  { bytes: Schema.Int, limit: Schema.Int },
) {}

/**
 * The task review's brief holds a NUL at byte `offset` of its UTF-8,
 * taken from the task file at `taskPath`: no argument of a process may
 * hold one, and Bun refuses such an argv element (correction 1, finding
 * F3). Nothing was published or appended.
 */
export class TaskReviewBriefHasNul extends Schema.TaggedError<TaskReviewBriefHasNul>()("TaskReviewBriefHasNul", {
  taskPath: Schema.String,
  offset: Schema.Int,
}) {}

/** One file a task review published, and whether it is there with its recorded SHA-256. */
export const FileIntegrity = Schema.Struct({ path: Schema.String, intact: Schema.Boolean })
/** One file's integrity; see {@link FileIntegrity}. */
export type FileIntegrity = typeof FileIntegrity.Type

/**
 * A task review with its record: its operation, the copy and HEAD it
 * reviewed, whether the worktree held HEAD alone or HEAD plus uncommitted
 * changes (owner ruling R4, F3), its outcome and whether that outcome is usable for a reviewer
 * (`Success` or `ChangesRequested`), how many findings it recorded (none
 * when it recorded no findings), its rollout record, and each of its
 * files with its integrity: the task copy, each include copy, the brief,
 * the raw output, the handoff, the final message when Codex wrote one,
 * and the rollout copy when one was recorded.
 */
export class TaskReviewDone extends Schema.TaggedClass<TaskReviewDone>()("TaskReviewDone", {
  opId: OpId,
  taskCopy: Schema.String,
  headRevision: Revision,
  worktree: ReviewedWorktree,
  outcome: StepOutcome,
  usable: Schema.Boolean,
  findings: Schema.Option(Schema.Int),
  rollout: TaskReviewRollout,
  files: Schema.Array(FileIntegrity),
}) {}

/** The process group a task review's reviewer led, and its start time when `ps` gave one. */
export const TaskReviewGroup = Schema.Struct({ pgid: Schema.Int, leaderStartedAt: Schema.Option(Schema.String) })
/** A task review's process group; see {@link TaskReviewGroup}. */
export type TaskReviewGroup = typeof TaskReviewGroup.Type

/**
 * A task review intended and never recorded (design review M3): it
 * crashed, was interrupted, or still runs. `group` is its reviewer's
 * process group when the launch was recorded, none otherwise, since the
 * reviewer is started before its launch is recorded; `headRevision` and
 * `worktree` are what its intent recorded of the worktree; `files` are the
 * copies and the brief published before the intent.
 */
export class TaskReviewIncomplete extends Schema.TaggedClass<TaskReviewIncomplete>()("TaskReviewIncomplete", {
  opId: OpId,
  taskCopy: Schema.String,
  headRevision: Revision,
  worktree: ReviewedWorktree,
  group: Schema.Option(TaskReviewGroup),
  files: Schema.Array(FileIntegrity),
}) {}

/** One task review as `task status` shows it; see the members. */
export const TaskReviewShown = Schema.Union([TaskReviewDone, TaskReviewIncomplete])
/** One task review as shown; see {@link TaskReviewShown}. */
export type TaskReviewShown = typeof TaskReviewShown.Type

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
/** The reviews of one digest; see {@link TaskDigestReviews}. */
export type TaskDigestReviews = typeof TaskDigestReviews.Type

/** The task path holds a regular file whose bytes have `sha256`. */
export class TaskFilePresent extends Schema.TaggedClass<TaskFilePresent>()("TaskFilePresent", { sha256: Sha256 }) {}

/** No regular file is at the task path: it was moved or deleted, or something else is there. */
export class TaskFileAbsent extends Schema.TaggedClass<TaskFileAbsent>()("TaskFileAbsent", {}) {}

/** What is at the task path now; see the members. */
export const TaskFileNow = Schema.Union([TaskFilePresent, TaskFileAbsent])
/** What is at the task path now; see {@link TaskFileNow}. */
export type TaskFileNow = typeof TaskFileNow.Type

/**
 * What `task status <task file>` reports (owner ruling 5): the path,
 * absolute with every link resolved, what is there now, and the reviews
 * of each digest recorded for it, the current digest first (shown even
 * with no review), then every earlier one in the order the log first
 * recorded it. A missing file shows its whole history.
 */
export class TaskStatusReport extends Schema.TaggedClass<TaskStatusReport>()("TaskStatusReport", {
  taskPath: Schema.String,
  now: TaskFileNow,
  digests: Schema.Array(TaskDigestReviews),
}) {}

/**
 * The state directory has no project log, so no review is recorded: the
 * directory and the log looked for, and the report on an empty history,
 * which still names the task path, resolved, and what is there now, its
 * digest or that it is absent (correction 2, finding F4).
 */
export class TaskStatusStateMissing extends Schema.TaggedClass<TaskStatusStateMissing>()("TaskStatusStateMissing", {
  stateDir: Schema.String,
  logPath: Schema.String,
  report: TaskStatusReport,
}) {}

/** What `task status` reports; see the members. */
export const TaskStatusOutcome = Schema.Union([TaskStatusReport, TaskStatusStateMissing])
/** What `task status` reports; see {@link TaskStatusOutcome}. */
export type TaskStatusOutcome = typeof TaskStatusOutcome.Type
