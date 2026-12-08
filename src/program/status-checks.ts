// The worktree check, the kept-ref listing and close's HEAD read `status`
// runs, or the skipped stand-ins that say why nothing ran; apart from the
// status wiring because they decide only from the settled target and git's
// HOME.
import {
  Array as Arr,
  Boolean as Bool,
  Effect,
  Match,
  Option,
  Result,
} from "effect"
import type { GitHomeRefused } from "../domain/git-home.ts"
import type { TargetBinding } from "../domain/target.ts"
import { startGit } from "../runtime/git.ts"
import type { StartGit } from "../runtime/git-runners.ts"
import type { ReadProcesses } from "../runtime/processes.ts"
import { gitHomePath } from "./git-home.ts"
import { handoffGitWith } from "./handoff-git.ts"
import { checkedHead } from "./startup-check.ts"
import { type CheckWorktree, WorktreeUnready } from "./session-git.ts"
import { type ListKeptRefs, listKeptRefsWith } from "./snapshot-keeper.ts"
import type { ReadSessionHead, StatusCapabilities } from "./status-context.ts"
import type { StatusTarget } from "./status-target.ts"
import { worktreeProgramWith } from "./worktree.ts"

/** The names of status's git reads. */
export type GitReadNames = "checkWorktree" | "listKeptRefs" | "readSessionHead"

/** The git reads among status's capabilities. */
export type StatusGitReads = Pick<StatusCapabilities, GitReadNames>

/**
 * What status runs outside its stores: the process listing, and the git
 * close's HEAD read starts (production passes Runtime's `startGit`).
 */
export interface StatusProbes {
  readonly readProcesses: ReadProcesses
  readonly headGit: StartGit
}

/** What status read of git's HOME: its path and its judgment. */
export interface GitHomeTaken {
  readonly home: string
  readonly homeJudged: Result.Result<void, GitHomeRefused>
}

/**
 * The git reads status runs over `settled` and git's HOME as `taken`
 * judged it, in the state directory `stateDir`: the worktree check
 * ({@link checkFor}), the kept-ref listing ({@link listFor}) and close's
 * HEAD read ({@link headReaderFor}), which runs its git through
 * `headGit`.
 */
export const gitReadsFor = (
  settled: StatusTarget,
  taken: GitHomeTaken,
  stateDir: string,
  headGit: StartGit,
): StatusGitReads => ({
  checkWorktree: checkFor(settled, taken.homeJudged, stateDir),
  listKeptRefs: listFor(settled, taken.homeJudged, taken.home),
  readSessionHead: headReaderFor(settled, taken.homeJudged, stateDir, headGit),
})

/**
 * Close's HEAD read for `next` (dogfood-28 owner ruling 4), under the
 * worktree check's conditions: close's own (`handoffGitWith`, git pinned
 * to the session's recorded identity, `headGit` starting it) when a
 * target is in force, no layout is refused and git's HOME is usable; none
 * otherwise, where the command would fail in its setup, which `next`
 * presumes, so it reads nothing.
 */
export const headReaderFor = (
  settled: StatusTarget,
  homeJudged: Result.Result<void, GitHomeRefused>,
  stateDir: string,
  headGit: StartGit,
): Option.Option<ReadSessionHead> =>
  Match.value(settled.inForce).pipe(
    Match.tag("NoTargetInForce", () => Option.none()),
    Match.orElse((target) =>
      Bool.match(setupUsable(settled, homeJudged), {
        onFalse: () => Option.none(),
        onTrue: () =>
          Option.some(headReader(target.binding, stateDir, headGit)),
      }),
    ),
  )

/**
 * The worktree check status runs: production's, when a target is in
 * force, no layout is refused and git's HOME is usable; otherwise one
 * that runs nothing and says why (re-review R03, batch review B02).
 */
export const checkFor = (
  settled: StatusTarget,
  homeJudged: Result.Result<void, GitHomeRefused>,
  stateDir: string,
): CheckWorktree =>
  Match.value(settled.inForce).pipe(
    Match.tag("NoTargetInForce", () => skippedCheck("no target is in force")),
    Match.orElse((target) =>
      Arr.isReadonlyArrayNonEmpty(settled.findings)
        ? skippedCheck("a layout is refused")
        : Result.match(homeJudged, {
            onSuccess: () =>
              worktreeCheck(target.binding, gitHomePath(stateDir), stateDir),
            onFailure: homeRefusedCheck,
          }),
    ),
  )

/**
 * The listing of kept refs status runs (dogfood-8 owner ruling 6), under
 * the worktree check's conditions: the real one, read-only, when a target
 * is in force, no layout is refused and git's HOME is usable; otherwise
 * one that runs nothing and fails with the reason, which status reports
 * as the listing skipped.
 */
export const listFor = (
  settled: StatusTarget,
  homeJudged: Result.Result<void, GitHomeRefused>,
  home: string,
): ListKeptRefs =>
  Match.value(settled.inForce).pipe(
    Match.tag("NoTargetInForce", () => skippedListing("no target is in force")),
    Match.orElse(() =>
      Arr.isReadonlyArrayNonEmpty(settled.findings)
        ? skippedListing("a layout is refused")
        : Result.match(homeJudged, {
            onSuccess: () => listKeptRefsWith(startGit)(home),
            onFailure: (refused) => skippedListing(homeRefusedReason(refused)),
          }),
    ),
  )

/**
 * The worktree check production gives the other commands, run with the usable
 * HOME `home`.
 */
const worktreeCheck = (
  target: TargetBinding,
  home: string,
  stateDir: string,
): CheckWorktree => {
  const worktree = worktreeProgramWith(
    startGit,
    target.attributeAllowance,
  )(home)
  const handoffGit = handoffGitWith(startGit, target.attributeAllowance)(
    home,
    stateDir,
  )
  return (recorded, base) =>
    checkedHead({ worktree, home, handoffGit }, recorded, base)
}

/**
 * Close's HEAD read over `target`'s attribute allowance, git's HOME in the
 * state directory `stateDir`, and `headGit`.
 */
const headReader = (
  target: TargetBinding,
  stateDir: string,
  headGit: StartGit,
): ReadSessionHead => {
  const handoffGit = handoffGitWith(headGit, target.attributeAllowance)(
    gitHomePath(stateDir),
    stateDir,
  )
  return (identity) => handoffGit(identity).readHead()
}

/**
 * Whether `settled` holds no layout finding and git's HOME passed its
 * judgment: with a target in force, where status runs its git.
 */
const setupUsable = (
  settled: StatusTarget,
  homeJudged: Result.Result<void, GitHomeRefused>,
): boolean =>
  Arr.isReadonlyArrayEmpty(settled.findings) && Result.isSuccess(homeJudged)

/** A listing of kept refs that runs nothing and fails with `reason`. */
const skippedListing =
  (reason: string): ListKeptRefs =>
  () =>
    Effect.fail({ reason: `${reason}; ref listing skipped` })

/** Why git's HOME cannot be used, in words. */
const homeRefusedReason = (refused: GitHomeRefused): string =>
  `git's HOME ${refused.path} cannot be used (${refused.reasons.join("; ")})`

/** The worktree check skipped because git's HOME is refused. */
const homeRefusedCheck = (refused: GitHomeRefused): CheckWorktree =>
  skippedCheck(homeRefusedReason(refused))

/**
 * A worktree check that runs nothing and fails with `reason`, so no git command
 * runs.
 */
const skippedCheck =
  (reason: string): CheckWorktree =>
  () =>
    Effect.fail(
      new WorktreeUnready({ reason: `${reason}; worktree check skipped` }),
    )
