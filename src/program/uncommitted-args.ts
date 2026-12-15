// The git argv of the uncommitted-changes reading: status, the tracked
// diff, the untracked list and the HEAD check, none taking the index lock.
import type { Revision } from "../domain/ids.ts"

/**
 * Git's global option that keeps a read-only command from taking the index lock
 * or rewriting the index.
 */
export const noOptionalLocks = "--no-optional-locks"

/** Porcelain status for a runner that supplies the global lock option. */
export const uncommittedStatusCommand: ReadonlyArray<string> = [
  "status",
  "--porcelain=v1",
  "-z",
  "--untracked-files=all",
]

/** Step 1's command: every change, each untracked file listed by itself. */
export const uncommittedStatusArgs: ReadonlyArray<string> = [
  noOptionalLocks,
  ...uncommittedStatusCommand,
]

/**
 * Step 2's untracked files, as status counts them: not ignored, each file by
 * itself.
 */
export const untrackedArgs: ReadonlyArray<string> = [
  noOptionalLocks,
  "ls-files",
  "-z",
  "--others",
  "--exclude-standard",
]

/** Step 3's command: the revision HEAD names now. */
export const headCheckArgs: ReadonlyArray<string> = [
  "rev-parse",
  "--verify",
  "HEAD",
]

/**
 * Step 2's tracked diff against `head`, the revision the worktree check
 * returned, never `HEAD` (dogfood-18a ruling 3): the index's and the
 * working tree's changes together, binary included.
 */
export const trackedDiffArgs = (head: Revision): ReadonlyArray<string> => [
  noOptionalLocks,
  "diff",
  "--binary",
  "--no-renames",
  "--no-ext-diff",
  "--no-textconv",
  "--no-color",
  head,
  "--",
]
