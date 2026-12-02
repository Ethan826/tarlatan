// The events of a task review (`tl task review`, dogfood-17; design
// "The log", "The launch protocol"): Codex reviews a task file before a
// session opens, outside any session. `TaskReviewIntended` records the
// published copies of the task and its includes with their digests, the
// worktree's HEAD and the brief; `TaskReviewLaunched` the Codex process
// group; `TaskReviewRecorded` the outcome, the findings when usable, the
// rollout and the review's files. All three need log format 3, so v0.2.x
// refuses a log that holds one as newer rather than dropping it.
// Re-exported by events.ts, which holds the union.
import { Schema } from "effect"
import { Client } from "./clients.ts"
import { Findings } from "./findings.ts"
import { OpId, Revision, ThreadId } from "./ids.ts"
import { StepOutcome } from "./outcomes.ts"
import { Sha256 } from "./session.ts"

const pathText = Schema.String.check(Schema.isNonEmpty())

/** A file tarlatan published in the state directory: its path and the SHA-256 of its bytes. */
export const RecordedFile = Schema.Struct({ path: pathText, sha256: Sha256 })
/** A published file; see {@link RecordedFile}. */
export type RecordedFile = typeof RecordedFile.Type

/**
 * One include of a task review: the owner's file at `source` (absolute,
 * every link resolved), published as `copy` with the copy's `sha256`. The
 * reviewer is told the copy's path, never the source's.
 */
export const TaskReviewInclude = Schema.Struct({ source: pathText, copy: pathText, sha256: Sha256 })
/** One include of a task review; see {@link TaskReviewInclude}. */
export type TaskReviewInclude = typeof TaskReviewInclude.Type

/**
 * The worktree held exactly HEAD when the task review began: `git status`
 * listed nothing, no tracked change and no untracked file (owner ruling
 * R4, F3).
 */
export class WorktreeClean extends Schema.TaggedClass<WorktreeClean>()("WorktreeClean", {}) {}

/**
 * The worktree held HEAD plus uncommitted changes when the task review
 * began (owner ruling R4, F3): `changesSha256` is the SHA-256 of a
 * manifest of those changes, the tracked diff against HEAD and each
 * untracked file's name with its contents' digest, so two reviews with
 * the same HEAD and the same digest saw the same files. The reviewer
 * reads the live worktree, so the digest is of the state when the review
 * began, under the project lock.
 */
export class WorktreeUncommitted extends Schema.TaggedClass<WorktreeUncommitted>()("WorktreeUncommitted", {
  changesSha256: Sha256,
}) {}

/** What the worktree held beyond HEAD when a task review began; see the members. */
export const ReviewedWorktree = Schema.Union([WorktreeClean, WorktreeUncommitted])
/** What the worktree held beyond HEAD; see {@link ReviewedWorktree}. */
export type ReviewedWorktree = typeof ReviewedWorktree.Type

/**
 * Task review `opId` is about to launch its reviewer (design "The launch
 * protocol", step 5): the task file at `taskPath` (absolute, every link
 * resolved) published as `taskCopy`, whose bytes hash to `taskSha256`;
 * each include in the owner's order; the worktree's HEAD the review runs
 * on and whether the worktree was clean, or the digest of its uncommitted
 * changes (owner ruling R4, F3); the reviewer's `client`; and the brief,
 * published before this record. The digest is the copy's, so an edit of
 * the task file after the copy changes neither it nor the brief. Needs
 * log format 3.
 */
export class TaskReviewIntended extends Schema.TaggedClass<TaskReviewIntended>()("TaskReviewIntended", {
  opId: OpId,
  taskPath: pathText,
  taskCopy: pathText,
  taskSha256: Sha256,
  includes: Schema.Array(TaskReviewInclude),
  headRevision: Revision,
  worktree: ReviewedWorktree,
  client: Client,
  brief: RecordedFile,
}) {}

/**
 * Task review `opId`'s reviewer started as the leader of process group
 * `pgid`, whose start time `ps` printed as `leaderStartedAt` (absent when
 * it could not be read), as `Launched` records a step's (design review
 * M3). An intended review with no record names this group, so an orphan
 * is visible. Needs log format 3.
 */
export class TaskReviewLaunched extends Schema.TaggedClass<TaskReviewLaunched>()("TaskReviewLaunched", {
  opId: OpId,
  pgid: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
  leaderStartedAt: Schema.OptionFromOptionalKey(Schema.String.check(Schema.isNonEmpty())),
}) {}

/**
 * A task review's Codex rollout, found as `review` finds one (dogfood-9
 * owner ruling 8): the one file of thread `threadId` under the reviewer's
 * `CODEX_HOME/sessions`, at `sourcePath`, copied to `rolloutPath` in the
 * state directory with the copy's SHA-256.
 */
export class RolloutRecorded extends Schema.TaggedClass<RolloutRecorded>()("RolloutRecorded", {
  threadId: ThreadId,
  sourcePath: pathText,
  rolloutPath: pathText,
  rolloutSha256: Sha256,
}) {}

/** A task review's rollout was not recorded; `reason` says why, in free text. */
export class RolloutMissing extends Schema.TaggedClass<RolloutMissing>()("RolloutMissing", {
  reason: Schema.String,
}) {}

/** A task review's rollout record; see the members. */
export const TaskReviewRollout = Schema.Union([RolloutRecorded, RolloutMissing])
/** A task review's rollout record; see {@link TaskReviewRollout}. */
export type TaskReviewRollout = typeof TaskReviewRollout.Type

/**
 * A task review's files, each published before its record (owner ruling
 * on review I8): the raw output, the handoff (the final message, empty
 * when Codex wrote none), the final message's own file as Codex wrote
 * it, always present and empty when Codex wrote none (correction 3,
 * finding F5), and the findings draft, present
 * exactly when the record carries findings (correction 2, finding F5), so
 * `task status` judges the draft's integrity as it judges every other
 * file.
 */
export const TaskReviewFiles = Schema.Struct({
  raw: RecordedFile,
  handoff: RecordedFile,
  lastMessage: RecordedFile,
  draft: Schema.OptionFromOptionalKey(RecordedFile),
})
/** A task review's files; see {@link TaskReviewFiles}. */
export type TaskReviewFiles = typeof TaskReviewFiles.Type

/**
 * Task review `opId` ended with `outcome`, classified as a reviewer's
 * (design "The launch protocol", step 8). `findings` is present exactly
 * when the outcome is usable for a reviewer (`Success` or
 * `ChangesRequested`) and the findings block decoded, so `Success` carries
 * an empty list and an unusable review carries none at all; an empty list
 * never stands for "none". `rollout` is the rollout found or why not, and
 * `files` the review's published files. Needs log format 3.
 */
export class TaskReviewRecorded extends Schema.TaggedClass<TaskReviewRecorded>()("TaskReviewRecorded", {
  opId: OpId,
  outcome: StepOutcome,
  findings: Schema.OptionFromOptionalKey(Findings),
  rollout: TaskReviewRollout,
  files: TaskReviewFiles,
}) {}
