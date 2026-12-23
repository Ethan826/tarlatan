// The pre-checks that read git's config and the ignore sources of a
// worktree: the path equivalence, the exclude digest, the ignored files and
// `core.excludesFile`; each refuses with its reason when a read fails.
import type { RestoreRefused } from "../domain/restore.ts"
import { Effect, Result, String } from "effect"
import type { PathKey } from "../features/restore.ts"
import { caseFoldedPathKey, normalizedPathKey } from "../features/restore.ts"
import { decodeConfigBool } from "../format/config-bool.ts"
import { decodePathList } from "../format/path-list.ts"
import type { RunGit } from "../runtime/git-runners.ts"
import { excludePath, readExcludeDigest } from "../runtime/snapshot-refs.ts"
import { restoreArgs } from "../runtime/kept-ref-args.ts"
import { successExit } from "./snapshot-steps.ts"
import {
  described,
  refused,
  type RestoreSite,
  type RestoreTarget,
} from "./restore-site.ts"

/** The exit code of `git config --get` for a key that is not set. */
const unsetExit = 1

/** The path a refusal names for a changed `.git/info/exclude`. */
const excludeName = ".git/info/exclude"

/**
 * The key a refusal names when the repository's config sets an excludes file.
 */
const excludesFileKey = "core.excludesFile"

/**
 * The pre-checks' path equivalence (owner ruling R2 on review 2 F1):
 * NFC-normalized and case-folded when the worktree's config sets
 * `core.ignorecase` true, NFC-normalized only when it sets it false or
 * not at all. A config read that fails, or a value that does not decode,
 * refuses.
 */
export const pathKeyOf = (run: RunGit, cwd: string) =>
  Effect.flatMap(
    Effect.mapError(run(cwd, restoreArgs.ignoreCase), (failure) =>
      refused(`core.ignorecase could not be read: ${described(failure)}`),
    ),
    (output): Effect.Effect<PathKey, RestoreRefused> =>
      output.exitCode === unsetExit
        ? Effect.succeed(normalizedPathKey)
        : output.exitCode === successExit
          ? Result.match(decodeConfigBool(output.stdout), {
              onFailure: (issue) =>
                Effect.fail(
                  refused(`core.ignorecase could not be read: ${issue.reason}`),
                ),
              onSuccess: (folds) =>
                Effect.succeed(folds ? caseFoldedPathKey : normalizedPathKey),
            })
          : Effect.fail(
              refused(`core.ignorecase could not be read: ${output.stderr}`),
            ),
  )

/**
 * Refuses when the digest of `info/exclude` differs from the target's, or the
 * file cannot be read.
 */
export const excludeUnchanged = (site: RestoreSite, target: RestoreTarget) =>
  Effect.flatMap(
    Effect.mapError(readExcludeDigest(site.worktree.commonDir), (failure) =>
      refused(
        String.ReducerConcat.combineAll([
          `${excludePath(site.worktree.commonDir)} could not be read: `,
          failure.reason,
        ]),
        [excludeName],
      ),
    ),
    (digest) =>
      digest === target.excludeDigest
        ? Effect.void
        : Effect.fail(
            refused(
              "the digest of .git/info/exclude differs from the target's",
              [excludeName],
            ),
          ),
  )

/**
 * The ignored untracked files, each listed by itself; a failed or undecodable
 * listing refuses.
 */
export const ignoredFiles = (run: RunGit, cwd: string) =>
  Effect.flatMap(
    Effect.mapError(run(cwd, restoreArgs.ignoredFiles), (failure) =>
      refused(`ignored files could not be listed: ${described(failure)}`),
    ),
    (output) =>
      output.exitCode === successExit
        ? Effect.mapError(
            Effect.fromResult(decodePathList(output.stdout)),
            (issue) =>
              refused(`ignored files could not be listed: ${issue.reason}`),
          )
        : Effect.fail(
            refused(`ignored files could not be listed: ${output.stderr}`),
          ),
  )

/**
 * Refuses when the repository's config sets `core.excludesFile` (owner
 * ruling, dogfood-8 review I10), whose rules no snapshot or digest
 * covers; a config read that fails otherwise refuses too.
 */
export const noExcludesFile = (run: RunGit, cwd: string) =>
  Effect.flatMap(
    Effect.mapError(run(cwd, restoreArgs.excludesFile), (failure) =>
      refused(`the config could not be read: ${described(failure)}`),
    ),
    (output) =>
      output.exitCode === unsetExit
        ? Effect.void
        : output.exitCode === successExit
          ? Effect.fail(
              refused("the repository's config sets core.excludesFile", [
                excludesFileKey,
              ]),
            )
          : Effect.fail(
              refused(`the config could not be read: ${output.stderr}`),
            ),
  )
