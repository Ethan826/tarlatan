// The paths that differ between two trees (dogfood-22 owner ruling 7):
// `git diff-tree -r -z --no-renames <from> <to>` through the pinned text
// runner, decoded by Format's `raw-diff.ts`. Every way the read can fail is
// `ChangedPathsUnread`: a run the runner itself fails (output that is not
// UTF-8 among them; correction finding 11), a non-zero exit, and output
// the decoder refuses.
import { Array as Arr, Effect } from "effect"
import type { Revision } from "../domain/ids.ts"
import { decodeRawDiff } from "../format/raw-diff.ts"
import { ChangedPathsUnread } from "./session-errors.ts"
import type { PathChangesGit } from "./session-git.ts"

/** The exit code of a git command that succeeded. */
const successExit = 0

/**
 * Every path that differs from tree `from` to tree `to`, in git's order.
 * Fails with {@link ChangedPathsUnread} when the run fails, exits non-zero
 * or prints what does not decode; `reason` says which.
 */
export const pathChangesBetween = (
  git: PathChangesGit,
  from: Revision,
  to: Revision,
) =>
  Effect.flatMap(rawPathChanges(git, from, to), (output) =>
    output.exitCode === successExit
      ? Effect.mapError(
          Effect.fromResult(decodeRawDiff(output.stdout)),
          (issue) => new ChangedPathsUnread({ reason: issue.reason }),
        )
      : Effect.fail(new ChangedPathsUnread({ reason: output.stderr })),
  )

/**
 * The raw run, a failure of the runner itself (its `GitCommandFailed`,
 * which keeps git's arguments and stderr) as {@link ChangedPathsUnread}.
 */
const rawPathChanges = (git: PathChangesGit, from: Revision, to: Revision) =>
  Effect.mapError(
    git.pathChanges(from, to),
    (failed) =>
      new ChangedPathsUnread({
        reason: `git ${Arr.join(failed.args, " ")} failed: ${failed.stderr}`,
      }),
  )
