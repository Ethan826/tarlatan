// The restore of a kept tree onto the supervisor worktree (v0.2.0
// design, "The restore", steps 1, 3 and 4; dogfood-8 owner ruling 7). Two
// functions, so a caller can append its request event between them
// (design step 2, dogfood-8b; review B4):
//
// - `precheckRestore` touches nothing and refuses, in order, when the
//   worktree's HEAD is not the session's base; when an ignore source
//   differs (pre-check 1: two `.gitignore` paths of one tree that are one
//   path under the equivalence below, review 3 F1; a `.gitignore` between
//   a fresh snapshot and the target, each at its exact path; the digest of
//   `.git/info/exclude` against the target's, a `.gitignore` that is itself
//   ignored, or `core.excludesFile` set in the repository's config); or when an
//   ignored file collides with the target (pre-check 2). Every pre-check
//   compares paths in Unicode canonical composition (NFC), and case-folded too
//   when the worktree's config sets `core.ignorecase` true (owner ruling R2 on
//   review 2 F1). Any read that fails before anything is touched is a refusal
//   too, with its reason.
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
import { Array as Arr, Effect, Option, Result, String as Str } from "effect"
import type { AttributeAllowance } from "../domain/attribute-allowance.ts"
import type { Revision } from "../domain/ids.ts"
import {
  Restored,
  RestoreIncomplete,
  type RestoreRefused,
  type RestoreResult,
  RestoreUnverified,
} from "../domain/restore.ts"
import type { RecordedGitIdentity } from "../domain/session.ts"
import { decodeNameStatus } from "../format/name-status.ts"
import { pinnedGitWith } from "../runtime/git-environment.ts"
import { type RunGit, type StartGit } from "../runtime/git-runners.ts"
import { restoreArgs } from "../runtime/kept-ref-args.ts"
import { snapshotArgs } from "../runtime/snapshot.ts"
import { precheckRestoreWith } from "./restore-precheck.ts"
import {
  described,
  freshTree,
  type RestoreSite,
  type RestoreTarget,
} from "./restore-site.ts"
import { successExit } from "./snapshot-steps.ts"

/**
 * The restore in one recorded worktree, as the injected capability
 * `SessionCapabilities.restorer` gives it (dogfood-8b owner ruling 6;
 * review B1): its pre-check, which touches nothing, and its steps with
 * their verdict, each against the session's base `base`. Production
 * builds it with {@link restorerWith}; a test may pass a fake that records
 * each call and returns a scripted verdict.
 */
export interface Restorer {
  /**
   * The pre-checks: none when the restore may run, or the first refusal. Never
   * fails.
   */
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

/** What the unverified result for unreadable paths names. */
interface UnreadInput {
  readonly target: Revision
  readonly fresh: Revision
  readonly args: ReadonlyArray<string>
  readonly messages: ReadonlyArray<string>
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

/**
 * Runs one step; what it printed when it failed or could not run, none when it
 * exited 0.
 */
const stepMessage = (run: RunGit, cwd: string, args: ReadonlyArray<string>) =>
  Effect.match(run(cwd, args), {
    onFailure: (failure) =>
      Option.some(`git ${Arr.join(args, " ")}: ${failure.stderr}`),
    onSuccess: (output) =>
      output.exitCode === successExit
        ? Option.none()
        : Option.some(
            Str.ReducerConcat.combineAll([
              `git ${Arr.join(args, " ")} exited `,
              `${String(output.exitCode)}: ${output.stderr}`,
            ]),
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
  const unread = unreadPaths({ target, fresh, args, messages })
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

/** The `RestoreUnverified` for a diff whose paths could not be read. */
const unreadPaths =
  (input: UnreadInput) =>
  (reason: string): RestoreResult =>
    new RestoreUnverified({
      reason: Arr.join(
        [
          Str.ReducerConcat.combineAll([
            `the fresh tree ${input.fresh} differs from the target `,
            `${input.target}, and its paths could not be read`,
          ]),
          `git ${Arr.join(input.args, " ")}: ${reason}`,
          ...input.messages,
        ],
        "; ",
      ),
    })
