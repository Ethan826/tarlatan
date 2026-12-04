// The worktree check and the kept-ref listing `status` runs, or the skipped
// stand-ins that say why nothing ran; apart from the status wiring because
// they decide only from the settled target and git's HOME.
import { Array as Arr, Effect, Match, Result } from "effect"
import type { GitHomeRefused } from "../domain/git-home.ts"
import type { TargetBinding } from "../domain/target.ts"
import { startGit } from "../runtime/git.ts"
import { gitHomePath } from "./git-home.ts"
import { handoffGitWith } from "./handoff-git.ts"
import { checkedHead } from "./startup-check.ts"
import { type CheckWorktree, WorktreeUnready } from "./session-context.ts"
import { type ListKeptRefs, listKeptRefsWith } from "./snapshot-keeper.ts"
import type { StatusTarget } from "./status-target.ts"
import { worktreeProgramWith } from "./worktree.ts"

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
