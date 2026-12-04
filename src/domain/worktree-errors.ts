// The refusals and failures of creating and checking the supervisor
// worktree, apart from worktree.ts because they are errors, not readings.
import { Schema } from "effect"
import { GitText } from "./git-text.ts"

const worktreeBranchExistsClass = Schema.TaggedError<WorktreeBranchExists>()
/** Creation refused: the branch already exists. Nothing is cleaned up. */
export class WorktreeBranchExists extends worktreeBranchExistsClass(
  "WorktreeBranchExists",
  { branch: GitText },
) {}

const worktreePathExistsClass = Schema.TaggedError<WorktreePathExists>()
/**
 * Creation refused: something already exists at the path. Nothing is cleaned
 * up.
 */
export class WorktreePathExists extends worktreePathExistsClass(
  "WorktreePathExists",
  { path: GitText },
) {}

const worktreePathNotAbsoluteClass =
  Schema.TaggedError<WorktreePathNotAbsolute>()
/**
 * Creation refused: the requested path is not absolute (owner ruling on
 * R3 of the B11a review). Git would resolve a relative path against the
 * owner's checkout and read one starting with `-` as an option, so the
 * path is checked before any precheck or git command. Nothing is created.
 */
export class WorktreePathNotAbsolute extends worktreePathNotAbsoluteClass(
  "WorktreePathNotAbsolute",
  { path: Schema.String },
) {}

const worktreeRecordInvalidClass = Schema.TaggedError<WorktreeRecordInvalid>()
/**
 * The startup check was given a recorded worktree with an empty path,
 * branch, git directory or common directory (owner ruling on R4 of the
 * B11a review). `reason` is the schema's message. Nothing was checked.
 */
export class WorktreeRecordInvalid extends worktreeRecordInvalidClass(
  "WorktreeRecordInvalid",
  { reason: Schema.String },
) {}

const worktreeNotAsCreatedClass = Schema.TaggedError<WorktreeNotAsCreated>()
/**
 * Creation found the new worktree other than requested (owner ruling 1 on
 * B11a): its top level is not the requested path with symlinks resolved,
 * or its HEAD is not `refs/heads/tarlatan/<name>`. `headRef` is what
 * `rev-parse --symbolic-full-name HEAD` printed. The worktree is left in
 * place, locked; nothing is cleaned up.
 */
export class WorktreeNotAsCreated extends worktreeNotAsCreatedClass(
  "WorktreeNotAsCreated",
  {
    requestedPath: GitText,
    toplevel: GitText,
    expectedRef: GitText,
    headRef: GitText,
  },
) {}

/**
 * A path could not be inspected (stat or realpath failed other than by
 * absence).
 */
export class PathUnreadable extends Schema.TaggedError<PathUnreadable>()(
  "PathUnreadable",
  { path: GitText, reason: Schema.String },
) {}

/**
 * The regular file at `path` holds `bytes`, more than the `limit` its
 * reader was given (dogfood-18a, the owner's ruling R6): measured by
 * fstat(2) on the open descriptor before any byte was read, or, for a file
 * that grew after that fstat, on the bytes read.
 */
export class FileTooLarge extends Schema.TaggedError<FileTooLarge>()(
  "FileTooLarge",
  { path: GitText, bytes: Schema.Int, limit: Schema.Int },
) {}

/**
 * A git command could not run, exited non-zero, or printed bytes that are
 * not valid UTF-8 (review finding B17; `stderr` then names that). `exitCode`
 * is none when git did not start or was ended by a signal.
 */
export class GitCommandFailed extends Schema.TaggedError<GitCommandFailed>()(
  "GitCommandFailed",
  {
    args: Schema.Array(Schema.String),
    exitCode: Schema.Option(Schema.Int),
    stderr: Schema.String,
  },
) {}

const gitOutputUndecodableClass = Schema.TaggedError<GitOutputUndecodable>()
/** A git command's output did not have the expected shape. */
export class GitOutputUndecodable extends gitOutputUndecodableClass(
  "GitOutputUndecodable",
  { args: Schema.Array(Schema.String), reason: Schema.String },
) {}
