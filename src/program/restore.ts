// The restore of a kept tree onto the supervisor worktree (v0.2.0
// design, "The restore", steps 1, 3 and 4; dogfood-8 owner ruling 7). Two
// functions, so a caller can append its request event between them
// (design step 2, dogfood-8b; review B4):
//
// - `precheckRestore` touches nothing and refuses, in order, when the
//   worktree's HEAD is not the session's base; when an ignore source
//   differs (pre-check 1: two `.gitignore` paths of one tree that are one
//   path under the equivalence below, review 3 F1; a `.gitignore` between
//   a fresh snapshot and the target, each at its exact path; the digest of `.git/info/exclude` against the target's, a
//   `.gitignore` that is itself ignored, or `core.excludesFile` set in
//   the repository's config); or when an ignored file collides with the
//   target (pre-check 2). Every pre-check compares paths in Unicode
//   canonical composition (NFC), and case-folded too when the worktree's
//   config sets `core.ignorecase` true (owner ruling R2 on review 2 F1).
//   Any read that
//   fails before anything is touched is a refusal too, with its reason.
// - `applyRestore` runs `git read-tree --reset -u <tree>`, `git clean
//   -fd` and `git read-tree HEAD`, each run whatever the one before did,
//   then judges a fresh snapshot: equal to the target is `Restored`,
//   different is `RestoreIncomplete` with the differing paths and the
//   failed steps' messages, and a snapshot that cannot be taken, or a
//   difference whose paths cannot be read, is `RestoreUnverified`
//   (review F6).
//
// Every git command runs through the runner pinned to the recorded
// identity, so the worktree's own index is the one reset. HEAD, the base
// and every ref never move (claim C3); nothing here appends to the log.
// Steps 3 and 4 depend only on the target and the worktree, so running
// `applyRestore` again on any intermediate worktree reaches the same
// result (claim C4).
import { Array as Arr, Effect, Formatter, Match, Option, Result } from "effect"
import type { AttributeAllowance, TreeEntry } from "../domain/attributes.ts"
import type { Revision } from "../domain/ids.ts"
import {
  Restored,
  RestoreIncomplete,
  RestoreRefused,
  type RestoreResult,
  RestoreUnverified,
} from "../domain/restore.ts"
import type { RecordedGitIdentity, Sha256 } from "../domain/session.ts"
import {
  ambiguousIgnoreFiles,
  caseFoldedPathKey,
  collidingIgnoredFiles,
  differingIgnoreFiles,
  normalizedPathKey,
  type PathKey,
  selfIgnoredIgnoreFiles,
} from "../features/restore.ts"
import { decodeConfigBool } from "../format/config-bool.ts"
import { decodeNameStatus } from "../format/name-status.ts"
import { decodePathList } from "../format/path-list.ts"
import { decodeTreeRun } from "../format/tree-listing.ts"
import { pinnedGitWith, type RunGit, type StartGit } from "../runtime/git.ts"
import {
  excludePath,
  readExcludeDigest,
  restoreArgs,
} from "../runtime/snapshot-refs.ts"
import { snapshotArgs } from "../runtime/snapshot.ts"
import { checkedSnapshot, handoffGitWith, headWith } from "./handoff-git.ts"
import { listed, successExit } from "./snapshot-steps.ts"

/** Where a restore runs: the recorded worktree, the session's base and the state directory. */
export interface RestoreSite {
  /** The supervisor worktree's recorded identity, which pins every git command. */
  readonly worktree: RecordedGitIdentity
  /** The session's base revision: HEAD must be it, and it never moves. */
  readonly base: Revision
  /** Tarlatan's state directory, which holds each snapshot's temporary index. */
  readonly stateDir: string
}

/** What a restore puts back: a kept tree and the digest of `info/exclude` recorded with it. */
export interface RestoreTarget {
  readonly tree: Revision
  readonly excludeDigest: Sha256
}

/**
 * The restore in one recorded worktree, as the injected capability
 * `SessionCapabilities.restorer` gives it (dogfood-8b owner ruling 6;
 * review B1): its pre-check, which touches nothing, and its steps with
 * their verdict, each against the session's base `base`. Production
 * builds it with {@link restorerWith}; a test may pass a fake that records
 * each call and returns a scripted verdict.
 */
export interface Restorer {
  /** The pre-checks: none when the restore may run, or the first refusal. Never fails. */
  readonly precheck: (
    base: Revision,
    target: RestoreTarget,
  ) => Effect.Effect<Option.Option<RestoreRefused>>
  /** The restore's steps and the fresh snapshot's verdict. Never fails. */
  readonly apply: (
    base: Revision,
    target: RestoreTarget,
  ) => Effect.Effect<RestoreResult>
}

/**
 * The real restorer over the process call `start`, judging attribute
 * sources under `allowance`, for git's HOME `home` and the state
 * directory `stateDir`: {@link precheckRestoreWith} and
 * {@link applyRestoreWith} in the worktree `identity`, as `handoffGit`
 * and the keeper are built (production.ts).
 */
export const restorerWith =
  (start: StartGit, allowance: AttributeAllowance) =>
  (home: string, stateDir: string) =>
  (identity: RecordedGitIdentity): Restorer => ({
    precheck: (base, target) =>
      precheckRestoreWith(start, allowance)(home)(
        { worktree: identity, base, stateDir },
        target,
      ),
    apply: (base, target) =>
      applyRestoreWith(start, allowance)(home)(
        { worktree: identity, base, stateDir },
        target,
      ),
  })

/** The exit code of `git config --get` for a key that is not set. */
const unsetExit = 1

/** The path a refusal names for a changed `.git/info/exclude`. */
const excludeName = ".git/info/exclude"

/** The key a refusal names when the repository's config sets an excludes file. */
const excludesFileKey = "core.excludesFile"

/** A refusal with `why` and the paths to move. */
const refused = (why: string, paths: ReadonlyArray<string> = []) =>
  new RestoreRefused({ paths, why })

/** A failure as words: its fields as JSON. */
const described = (failure: unknown): string => Formatter.formatJson(failure)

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
 * The restore's steps and their verdict over the process call `start`,
 * judging attribute sources under `allowance`, for git's HOME `home` (see
 * the module comment). Never fails.
 */
export const applyRestoreWith =
  (start: StartGit, allowance: AttributeAllowance) =>
  (home: string) =>
  (site: RestoreSite, target: RestoreTarget): Effect.Effect<RestoreResult> =>
    Effect.gen(function* () {
      const run = pinnedGitWith(start)(home)(site.worktree)
      const cwd = site.worktree.path
      const steps = [
        restoreArgs.readTreeReset(target.tree),
        restoreArgs.clean,
        restoreArgs.readTreeHead,
      ]
      const messages = Arr.getSomes(
        yield* Effect.forEach(steps, (args) => stepMessage(run, cwd, args)),
      )
      return yield* Effect.matchEffect(
        freshTree(start, allowance, home, site),
        {
          onFailure: (failure) =>
            Effect.succeed<RestoreResult>(unverified(failure, messages)),
          onSuccess: (tree) =>
            tree === target.tree
              ? Effect.succeed<RestoreResult>(new Restored())
              : incomplete(run, cwd, target.tree, tree, messages),
        },
      )
    })

/**
 * The unverified result when the fresh snapshot could not be taken: its
 * reason holds the snapshot's failure, then every failed step's message
 * (review 2 F4). Only a verified exact restore drops the messages.
 */
const unverified = (
  failure: unknown,
  messages: ReadonlyArray<string>,
): RestoreResult =>
  new RestoreUnverified({
    reason: Arr.join(
      [
        `the fresh snapshot could not be taken: ${described(failure)}`,
        ...messages,
      ],
      "; ",
    ),
  })

/** Every pre-check in order; the first refusal fails with its `RestoreRefused`. */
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
    const head = yield* Effect.mapError(headWith(run, cwd), (failure) =>
      refused(`HEAD could not be read: ${described(failure)}`),
    )
    if (head !== site.base)
      return yield* Effect.fail(
        refused(`HEAD ${head} is not the session's base ${site.base}`),
      )
    const key = yield* pathKeyOf(run, cwd)
    const current = yield* Effect.mapError(
      freshTree(start, allowance, home, site),
      (failure) =>
        refused(
          `the worktree's snapshot could not be taken: ${described(failure)}`,
        ),
    )
    const currentEntries = yield* blobsOf(run, cwd, current)
    const targetEntries = yield* blobsOf(run, cwd, target.tree)
    yield* refusedFor(
      ambiguousIgnoreFiles(currentEntries, targetEntries, key),
      "two .gitignore paths of one tree are the same path under the worktree's path equivalence",
    )
    yield* refusedFor(
      differingIgnoreFiles(currentEntries, targetEntries, key),
      "a .gitignore differs between the worktree and the target",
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

/**
 * The pre-checks' path equivalence (owner ruling R2 on review 2 F1):
 * NFC-normalized and case-folded when the worktree's config sets
 * `core.ignorecase` true, NFC-normalized only when it sets it false or
 * not at all. A config read that fails, or a value that does not decode,
 * refuses.
 */
const pathKeyOf = (run: RunGit, cwd: string) =>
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

/** A refusal with `why` when `paths` is not empty. */
const refusedFor = (paths: ReadonlyArray<string>, why: string) =>
  Arr.isReadonlyArrayNonEmpty(paths)
    ? Effect.fail(refused(why, paths))
    : Effect.void

/**
 * A fresh snapshot of the worktree from the base, with the handoff's
 * attribute checks around it.
 */
const freshTree = (
  start: StartGit,
  allowance: AttributeAllowance,
  home: string,
  site: RestoreSite,
) =>
  checkedSnapshot(
    handoffGitWith(start, allowance)(home, site.stateDir)(site.worktree),
    site.base,
  )

/** Every blob and gitlink of `tree` (`ls-tree -r`); a failed listing refuses. */
const blobsOf = (run: RunGit, cwd: string, tree: Revision) =>
  Effect.mapError(listed(run, cwd, tree), (failure) =>
    refused(`tree ${tree} could not be listed: ${described(failure)}`),
  )

/** Every entry of `tree`, trees included (`ls-tree -r -t`); a failed or undecodable listing refuses. */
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

/** Refuses when the digest of `info/exclude` differs from the target's, or the file cannot be read. */
const excludeUnchanged = (site: RestoreSite, target: RestoreTarget) =>
  Effect.flatMap(
    Effect.mapError(readExcludeDigest(site.worktree.commonDir), (failure) =>
      refused(
        `${excludePath(site.worktree.commonDir)} could not be read: ${failure.reason}`,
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

/** The ignored untracked files, each listed by itself; a failed or undecodable listing refuses. */
const ignoredFiles = (run: RunGit, cwd: string) =>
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
const noExcludesFile = (run: RunGit, cwd: string) =>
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

/** Runs one step; what it printed when it failed or could not run, none when it exited 0. */
const stepMessage = (run: RunGit, cwd: string, args: ReadonlyArray<string>) =>
  Effect.match(run(cwd, args), {
    onFailure: (failure) =>
      Option.some(`git ${Arr.join(args, " ")}: ${failure.stderr}`),
    onSuccess: (output) =>
      output.exitCode === successExit
        ? Option.none()
        : Option.some(
            `git ${Arr.join(args, " ")} exited ${String(output.exitCode)}: ${output.stderr}`,
          ),
  })

/**
 * The incomplete result: the paths that differ between the target and the
 * fresh tree (`diff-tree`), with the steps' messages. A diff that fails or
 * does not decode is `RestoreUnverified` instead (review F6): an
 * incomplete result with no paths would hide the mismatch ruling 7
 * requires it to name. Its reason holds both trees, the diff's diagnostic
 * and the steps' messages.
 */
const incomplete = (
  run: RunGit,
  cwd: string,
  target: Revision,
  fresh: Revision,
  messages: ReadonlyArray<string>,
) => {
  const args = snapshotArgs.changedPaths(target, fresh)
  const unread = (reason: string): RestoreResult =>
    new RestoreUnverified({
      reason: Arr.join(
        [
          `the fresh tree ${fresh} differs from the target ${target}, and its paths could not be read`,
          `git ${Arr.join(args, " ")}: ${reason}`,
          ...messages,
        ],
        "; ",
      ),
    })
  return Effect.match(run(cwd, args), {
    onFailure: (failure) => unread(failure.stderr),
    onSuccess: (output): RestoreResult =>
      output.exitCode === successExit
        ? Result.match(decodeNameStatus(output.stdout), {
            onFailure: (issue) => unread(issue.reason),
            onSuccess: (changed) =>
              new RestoreIncomplete({
                paths: Arr.map(changed, (entry) => entry.path),
                messages,
              }),
          })
        : unread(output.stderr),
  })
}
