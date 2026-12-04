// What a task review refuses with and what `tl task status` reports
// (dogfood-17 owner rulings 3 and 5). A task review refuses, before it
// publishes or appends anything, a task or include path that is not a
// regular file, a brief too long for one argument, a brief holding a
// NUL, which no argument can carry, an untracked entry of the worktree it
// cannot record, and a HEAD that moved while the worktree was observed
// (dogfood-18a). `task status`
// reports, for a task path, every review recorded against each digest the
// path's bytes had, the current digest first: complete reviews with their
// outcome, whether it is usable, their files and whether each is intact,
// incomplete ones with their process group, and the other recorded paths
// whose bytes had the same digest. Program builds it, Features decides
// it, Format renders it as text, and `--json` encodes it through this
// schema.
import { Schema } from "effect"
import { Revision } from "./ids.ts"
export {
  FileIntegrity,
  TaskReviewDone,
  TaskReviewGroup,
  TaskReviewIncomplete,
  TaskReviewShown,
  TaskDigestReviews,
  TaskFilePresent,
  TaskFileAbsent,
  TaskFileNow,
  TaskStatusReport,
  TaskStatusStateMissing,
  TaskStatusOutcome,
} from "./task-status.ts"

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
export class NotARegularFile extends Schema.TaggedError<NotARegularFile>()(
  "NotARegularFile",
  {
    path: Schema.String,
  },
) {}

const taskReviewBriefTooLargeClass =
  Schema.TaggedError<TaskReviewBriefTooLarge>()
/**
 * The task review's brief is `bytes` long in UTF-8, more than the
 * `limit` ({@link maxBriefBytes}) one argument may hold (owner ruling 3,
 * step 4). When the task file's own bytes already exceed the limit,
 * `bytes` is the task file's size as fstat reported it on the open
 * descriptor, before any byte was read or decoded (dogfood-18a, the
 * owner's ruling R6 on review mx8eleha-9lq3ss, F1). Nothing was published
 * or appended.
 */
export class TaskReviewBriefTooLarge extends taskReviewBriefTooLargeClass(
  "TaskReviewBriefTooLarge",
  { bytes: Schema.Int, limit: Schema.Int },
) {}

const taskReviewBriefHasNulClass = Schema.TaggedError<TaskReviewBriefHasNul>()
/**
 * The task review's brief holds a NUL at byte `offset` of its UTF-8,
 * taken from the task file at `taskPath`: no argument of a process may
 * hold one, and Bun refuses such an argv element (correction 1, finding
 * F3). Nothing was published or appended.
 */
export class TaskReviewBriefHasNul extends taskReviewBriefHasNulClass(
  "TaskReviewBriefHasNul",
  {
    taskPath: Schema.String,
    offset: Schema.Int,
  },
) {}

const uncommittedEntryUnreadableClass =
  Schema.TaggedError<UncommittedEntryUnreadable>()
/**
 * An untracked entry that git listed in the supervisor worktree could not
 * be recorded by its contents (dogfood-18a ruling 2): `path` is relative
 * to the worktree, as git listed it; `reason` is `absent` when nothing was
 * there by the time it was read, and the entry reader's reason otherwise.
 * Nothing was published or appended.
 */
export class UncommittedEntryUnreadable extends uncommittedEntryUnreadableClass(
  "UncommittedEntryUnreadable",
  { path: Schema.String, reason: Schema.String },
) {}

/**
 * The supervisor worktree's HEAD was `recorded` when its observation
 * began, the revision the worktree check returned, and `now` after the
 * observation's last read (dogfood-18a ruling 3): the changes recorded may
 * belong to neither revision. Nothing was published or appended.
 */
export class WorktreeHeadMoved extends Schema.TaggedError<WorktreeHeadMoved>()(
  "WorktreeHeadMoved",
  {
    recorded: Revision,
    now: Revision,
  },
) {}
