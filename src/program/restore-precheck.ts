// The pre-checks of a restore, in order, touching nothing: the first
// refusal stops them (design step 1; pre-checks 1 and 2).
import { Array as Arr, Effect, Match, Option, String } from "effect"
import type { TreeEntry } from "../domain/attributes.ts"
import type { AttributeAllowance } from "../domain/attribute-allowance.ts"
import type { Revision } from "../domain/ids.ts"
import type { RestoreRefused } from "../domain/restore.ts"
import {
  ambiguousIgnoreFiles,
  collidingIgnoredFiles,
  differingIgnoreFiles,
  type PathKey,
  selfIgnoredIgnoreFiles,
} from "../features/restore.ts"
import { decodeTreeRun } from "../format/tree-listing.ts"
import { pinnedGitWith } from "../runtime/git-environment.ts"
import { type RunGit, type StartGit } from "../runtime/git-runners.ts"
import { restoreArgs } from "../runtime/kept-ref-args.ts"
import { headWith } from "./handoff-git.ts"
import {
  excludeUnchanged,
  ignoredFiles,
  noExcludesFile,
  pathKeyOf,
} from "./restore-ignore-reads.ts"
import {
  described,
  freshTree,
  refused,
  type RestoreSite,
  type RestoreTarget,
} from "./restore-site.ts"
import { listed } from "./snapshot-steps.ts"

/** What the ignore-file pre-checks compare: the git runner, key and tree. */
interface IgnoreReads {
  readonly run: RunGit
  readonly key: PathKey
  readonly tree: ReturnType<typeof freshTree>
}

/**
 * The pre-checks over the process call `start`, judging attribute sources
 * under `allowance`, for git's HOME `home` (see the module comment).
 * Succeeds with none when the restore may run, or with the
 * `RestoreRefused` of the first check that refused; never fails.
 */
export const precheckRestoreWith =
  (start: StartGit, allowance: AttributeAllowance) =>
  (home: string) =>
  (
    site: RestoreSite,
    target: RestoreTarget,
  ): Effect.Effect<Option.Option<RestoreRefused>> =>
    Effect.match(prechecked(start, allowance, home, site, target), {
      onFailure: (refusal) => Option.some(refusal),
      onSuccess: () => Option.none<RestoreRefused>(),
    })

/**
 * Every pre-check in order; the first refusal fails with its `RestoreRefused`.
 */
const prechecked = (
  start: StartGit,
  allowance: AttributeAllowance,
  home: string,
  site: RestoreSite,
  target: RestoreTarget,
) =>
  Effect.gen(function* () {
    const run = pinnedGitWith(start)(home)(site.worktree)
    const cwd = site.worktree.path
    yield* headAtBase(run, site)
    const key = yield* pathKeyOf(run, cwd)
    yield* ignoreFilesAgree(
      { run, key, tree: freshTree(start, allowance, home, site) },
      site,
      target,
    )
    yield* excludeUnchanged(site, target)
    const ignored = yield* ignoredFiles(run, cwd)
    yield* refusedFor(
      selfIgnoredIgnoreFiles(ignored, key),
      "a .gitignore in the worktree is itself ignored",
    )
    yield* noExcludesFile(run, cwd)
    const targetAll = yield* allEntriesOf(run, cwd, target.tree)
    yield* refusedFor(
      collidingIgnoredFiles(ignored, targetAll, key),
      "an ignored file collides with the target",
    )
  })

/** Refuses unless the worktree's HEAD, which must be readable, is the base. */
const headAtBase = (run: RunGit, site: RestoreSite) =>
  Effect.gen(function* () {
    const head = yield* Effect.mapError(
      headWith(run, site.worktree.path),
      (failure) => refused(`HEAD could not be read: ${described(failure)}`),
    )
    if (head !== site.base)
      return yield* Effect.fail(
        refused(`HEAD ${head} is not the session's base ${site.base}`),
      )
  })

/**
 * Pre-check 1 on the `.gitignore` files: no two paths of one tree are one
 * path, and none differs between a fresh snapshot of the worktree and the
 * target.
 */
const ignoreFilesAgree = (
  reads: IgnoreReads,
  site: RestoreSite,
  target: RestoreTarget,
) =>
  Effect.gen(function* () {
    const cwd = site.worktree.path
    const current = yield* Effect.mapError(reads.tree, (failure) =>
      refused(
        `the worktree's snapshot could not be taken: ${described(failure)}`,
      ),
    )
    const currentEntries = yield* blobsOf(reads.run, cwd, current)
    const targetEntries = yield* blobsOf(reads.run, cwd, target.tree)
    yield* refusedFor(
      ambiguousIgnoreFiles(currentEntries, targetEntries, reads.key),
      String.ReducerConcat.combineAll([
        "two .gitignore paths of one tree are the same path under the ",
        "worktree's path equivalence",
      ]),
    )
    yield* refusedFor(
      differingIgnoreFiles(currentEntries, targetEntries, reads.key),
      "a .gitignore differs between the worktree and the target",
    )
  })

/** A refusal with `why` when `paths` is not empty. */
const refusedFor = (paths: ReadonlyArray<string>, why: string) =>
  Arr.isReadonlyArrayNonEmpty(paths)
    ? Effect.fail(refused(why, paths))
    : Effect.void

/**
 * Every blob and gitlink of `tree` (`ls-tree -r`); a failed listing refuses.
 */
const blobsOf = (run: RunGit, cwd: string, tree: Revision) =>
  Effect.mapError(listed(run, cwd, tree), (failure) =>
    refused(`tree ${tree} could not be listed: ${described(failure)}`),
  )

/**
 * Every entry of `tree`, trees included (`ls-tree -r -t`); a failed or
 * undecodable listing refuses.
 */
const allEntriesOf = (run: RunGit, cwd: string, tree: Revision) =>
  Effect.flatMap(
    Effect.mapError(run(cwd, restoreArgs.listAll(tree)), (failure) =>
      refused(`tree ${tree} could not be listed: ${described(failure)}`),
    ),
    (output) =>
      Match.valueTags(decodeTreeRun(output), {
        TreeEntries: (decoded) =>
          Effect.succeed<ReadonlyArray<TreeEntry>>(decoded.entries),
        TreeNotListed: (failed) =>
          Effect.fail(
            refused(`tree ${tree} could not be listed: ${failed.stderr}`),
          ),
        TreeUndecodable: (failed) =>
          Effect.fail(
            refused(`tree ${tree} could not be listed: ${failed.reason}`),
          ),
      }),
  )
