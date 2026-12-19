// The events of a task review (`tl task review`, dogfood-17; design
// "The log", "The launch protocol"): the chosen client reviews a task file
// before a session opens, outside any session. `TaskReviewIntended` records the
// published copies of the task and its includes with their digests, the
// worktree's HEAD and the brief; `TaskReviewLaunched` the reviewer's process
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

/**
 * A file tarlatan published in the state directory: its path and the SHA-256 of
 * its bytes.
 */
export const RecordedFile = Schema.Struct({ path: pathText, sha256: Sha256 })
/** A published file; see {@link RecordedFile}. */
export type RecordedFile = typeof RecordedFile.Type

/**
 * One include of a task review: the owner's file at `source` (absolute,
 * every link resolved), published as `copy` with the copy's `sha256`. The
 * reviewer is told the copy's path, never the source's.
 */
export const TaskReviewInclude = Schema.Struct({
  source: pathText,
  copy: pathText,
  sha256: Sha256,
})
/** One include of a task review; see {@link TaskReviewInclude}. */
export type TaskReviewInclude = typeof TaskReviewInclude.Type

/**
 * `git status` printed nothing when the task review observed the worktree
 * (owner ruling R4, F3; dogfood-18a ruling 6). That is all it means: a
 * change git does not report at all, such as a `skip-worktree` or
 * `assume-unchanged` entry, is not seen, and it does not prove two
 * reviewers saw the same files.
 */
export class WorktreeClean extends Schema.TaggedClass<WorktreeClean>()(
  "WorktreeClean",
  {},
) {}
/** What the worktree held beyond HEAD; see {@link ReviewedWorktree}. */
export type ReviewedWorktree = typeof ReviewedWorktree.Type

/**
 * A task review's Codex rollout, found as `review` finds one (dogfood-9
 * owner ruling 8): the one file of thread `threadId` under the reviewer's
 * `CODEX_HOME/sessions`, at `sourcePath`, copied to `rolloutPath` in the
 * state directory with the copy's SHA-256.
 */
export class RolloutRecorded extends Schema.TaggedClass<RolloutRecorded>()(
  "RolloutRecorded",
  {
    threadId: ThreadId,
    sourcePath: pathText,
    rolloutPath: pathText,
    rolloutSha256: Sha256,
  },
) {}

/**
 * A task review's rollout was not recorded; `reason` says why, in free text.
 */
export class RolloutMissing extends Schema.TaggedClass<RolloutMissing>()(
  "RolloutMissing",
  {
    reason: Schema.String,
  },
) {}

/** A task review's rollout record; see the members. */
export const TaskReviewRollout = Schema.Union([RolloutRecorded, RolloutMissing])
/** A task review's rollout record; see {@link TaskReviewRollout}. */
export type TaskReviewRollout = typeof TaskReviewRollout.Type

/**
 * A task review's files, each published before its record (owner ruling
 * on review I8): the raw output, the handoff and the final message's own
 * file, both holding Codex's staged message or Claude's last result,
 * always present and empty when there was no message (correction 3,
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

const worktreeUncommittedClass = Schema.TaggedClass<WorktreeUncommitted>()
/**
 * `git status` printed something when the task review observed the
 * worktree (owner ruling R4, F3; dogfood-18a rulings 1 and 6):
 * `changesSha256` is the SHA-256 of a manifest holding the SHA-256 of the
 * raw net tracked diff against the checked HEAD and each untracked path
 * git listed with its recorded description. Equal digests mean equal
 * manifests: the same raw net diff and the same listed untracked paths,
 * each with the same description. They do not prove two reviewers saw the
 * same files: changes git does not report, a change `status` reports that
 * the net diff omits (a staged change edited back to HEAD), entries git
 * does not list, the kind and contents of special entries (each recorded
 * as `other`) and files written while they are read are not covered. The
 * reviewer reads the live worktree, which the reviewer reads after the
 * observation, under the project lock.
 */
export class WorktreeUncommitted extends worktreeUncommittedClass(
  "WorktreeUncommitted",
  {
    changesSha256: Sha256,
  },
) {}

/**
 * What the worktree held beyond HEAD when a task review began; see the members.
 */
export const ReviewedWorktree = Schema.Union([
  WorktreeClean,
  WorktreeUncommitted,
])

const taskReviewIntendedClass = Schema.TaggedClass<TaskReviewIntended>()
/**
 * Task review `opId` is about to launch its reviewer (design "The launch
 * protocol", step 5): the task file at `taskPath` (absolute, every link
 * resolved) published as `taskCopy`, whose bytes hash to `taskSha256`;
 * each include in the owner's order; `headRevision` and whether the
 * worktree was clean, or the digest of its uncommitted changes (owner
 * ruling R4, F3); the reviewer's `client`; and the brief, published
 * before this record. The digest is the copy's, so an edit of the task
 * file after the copy changes neither it nor the brief. Needs log
 * format 3.
 *
 * `headRevision` is the revision checked during the observation: the one
 * the worktree check returned, which the observation's tracked diff names
 * and which was still HEAD when it read HEAD again after its last read
 * (dogfood-18a rulings 3 and 6; the owner's ruling R4 on review
 * mx8e5h5t-2yddoz, F3). It is not a record of the HEAD the reviewer
 * reads: the reviewer launches afterwards, and HEAD may move
 * between the final check and the launch.
 */
export class TaskReviewIntended extends taskReviewIntendedClass(
  "TaskReviewIntended",
  {
    opId: OpId,
    taskPath: pathText,
    taskCopy: pathText,
    taskSha256: Sha256,
    includes: Schema.Array(TaskReviewInclude),
    headRevision: Revision,
    worktree: ReviewedWorktree,
    client: Client,
    brief: RecordedFile,
  },
) {}

const taskReviewLaunchedClass = Schema.TaggedClass<TaskReviewLaunched>()
/**
 * Task review `opId`'s reviewer started as the leader of process group
 * `pgid`, whose start time `ps` printed as `leaderStartedAt` (absent when
 * it could not be read), as `Launched` records a step's (design review
 * M3). An intended review with no record names this group, so an orphan
 * is visible. Needs log format 3.
 */
export class TaskReviewLaunched extends taskReviewLaunchedClass(
  "TaskReviewLaunched",
  {
    opId: OpId,
    pgid: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
    leaderStartedAt: Schema.OptionFromOptionalKey(
      Schema.String.check(Schema.isNonEmpty()),
    ),
  },
) {}

const taskReviewRecordedClass = Schema.TaggedClass<TaskReviewRecorded>()
/**
 * Task review `opId` ended with `outcome`, classified as a reviewer's
 * (design "The launch protocol", step 8). `findings` is present exactly
 * when the outcome is usable for a reviewer (`Success` or
 * `ChangesRequested`) and the findings block decoded, so `Success` carries
 * an empty list and an unusable review carries none at all; an empty list
 * never stands for "none". `rollout` is the rollout found or why not, and
 * `files` the review's published files. Needs log format 3.
 */
export class TaskReviewRecorded extends taskReviewRecordedClass(
  "TaskReviewRecorded",
  {
    opId: OpId,
    outcome: StepOutcome,
    findings: Schema.OptionFromOptionalKey(Findings),
    rollout: TaskReviewRollout,
    files: TaskReviewFiles,
  },
) {}
