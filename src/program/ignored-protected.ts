// The ignored untracked paths with a protected component and what is at
// each (Codex editing design, D2; review finding R1 of 2026-12-08): `git
// ls-files` over the protected names through the pinned runner, decoded by
// Format's `path-list.ts`, then each entry's digest read with `lstat`
// (runtime/ignored-entries.ts). Every way the read can fail is
// `ChangedPathsUnread`, which makes the attempt `Unclassified`.
import { Array as Arr, Effect, Result } from "effect"
import type { IgnoredEntry } from "../domain/protected-names.ts"
import { decodePathList } from "../format/path-list.ts"
import type { RunGit } from "../runtime/git-runners.ts"
import {
  entryDigest,
  ignoredProtectedArgs,
} from "../runtime/ignored-entries.ts"
import { ChangedPathsUnread } from "./session-errors.ts"

/** The exit code of a git command that succeeded. */
const successExit = 0

/**
 * Every ignored untracked path under `worktree` with a protected
 * component, in git's order, with its digest, read with `run`, which
 * production pins to the session's recorded identity.
 */
export const ignoredProtectedWith = (
  run: RunGit,
  worktree: string,
): Effect.Effect<ReadonlyArray<IgnoredEntry>, ChangedPathsUnread> =>
  Effect.flatMap(listed(run, worktree), (paths) =>
    Effect.forEach(paths, (path) => entryAt(worktree, path)),
  )

/** The listed paths; a failed, refused or undecodable run is unread. */
const listed = (run: RunGit, worktree: string) =>
  Effect.flatMap(
    Effect.mapError(
      run(worktree, ignoredProtectedArgs),
      (failed) =>
        new ChangedPathsUnread({
          reason: `git ${Arr.join(failed.args, " ")} failed: ${failed.stderr}`,
        }),
    ),
    (output) =>
      output.exitCode === successExit
        ? Effect.fromResult(
            Result.mapError(
              decodePathList(output.stdout),
              (issue) => new ChangedPathsUnread({ reason: issue.reason }),
            ),
          )
        : Effect.fail(new ChangedPathsUnread({ reason: output.stderr })),
  )

/** The entry at the relative `path` under `worktree`, with its digest. */
const entryAt = (worktree: string, path: string) =>
  Effect.mapBoth(entryDigest(`${worktree}/${path}`), {
    onFailure: (unreadable) =>
      new ChangedPathsUnread({
        reason: `${unreadable.path}: ${unreadable.reason}`,
      }),
    onSuccess: (digest): IgnoredEntry => ({ path, digest }),
  })
