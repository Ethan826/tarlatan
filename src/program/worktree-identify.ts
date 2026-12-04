// The startup check of the supervisor worktree: its listing and directory
// reads against the record, then the attribute check pinned to it.
import { directoryOf, undecodable } from "./worktree-reads.ts"
import { Effect, Result } from "effect"
import { WorktreeCreated } from "../domain/events.ts"
import { type AttributeAllowance } from "../domain/attribute-allowance.ts"
import { checkWorktree } from "../features/worktree-check.ts"
import { decodeWorktreeList } from "../format/worktree-list.ts"
import { type PinGit } from "../runtime/git-environment.ts"
import { type RunGit } from "../runtime/git-runners.ts"
import { listWorktreesWith, worktreeListArgs } from "../runtime/worktree.ts"
import { readDirectoryWith } from "../runtime/worktree-directory.ts"
import { checkAttributeSourcesWith } from "./attribute-sources.ts"

/** The startup-check half of `WorktreeProgram`. */
export interface WorktreeCheck {
  /**
   * The startup check: succeeds with the recorded worktree's entry when
   * `git worktree list --porcelain -z` lists its path on
   * `refs/heads/<branch>`, locked, and the directory there is present with
   * the recorded git identity; otherwise fails with `WorktreeCheckFailed`
   * naming each failed condition, and `run` stops and reports. When those
   * hold, the attribute check runs inside the supervisor worktree, so its
   * `config.worktree` applies, with git pinned to the recorded `gitDir`,
   * `path` and `commonDir` (plan B11d), against the recorded `base` (plan B11c)
   * and fails with `AttributeSourcesRefused`, including for any conditional
   * include (option R), or with `AttributeSourcesUnread` when only a read
   * failed; no working tree's `.gitattributes` is read. Fails with
   * `PathUnreadable` when the recorded path cannot be inspected, with
   * `GitCommandFailed` when git could not complete a command, an identity
   * read included (any exit but its no-repository report), and with
   * `WorktreeRecordInvalid` when a recorded field is empty. It never
   * prunes, unlocks or removes anything.
   */
  readonly identifyWorktree: ReturnType<typeof identifyWorktreeWith>
}

/**
 * {@link program/worktree!WorktreeProgram.identifyWorktree} over an injected
 * clean runner
 * `run`, pinned runner builder `pinTo` and root `.gitattributes`
 * `allowance` (decision M09). Lists the worktrees from the
 * recorded common directory through `run`, so the check runs even when
 * the worktree's own path is gone, and reads the recorded path's
 * directory, its identity reads included, through `run` too, so a moved
 * `.git` file or another repository there is still seen. The attribute
 * check runs only after the worktree conditions pass, through
 * `pinTo(worktree)`: git is pinned to the recorded `gitDir`, `path` and
 * `commonDir` (plan B11d) and runs in the supervisor worktree, so its
 * `config.worktree` applies, against the recorded base.
 */
export const identifyWorktreeWith = (
  run: RunGit,
  pinTo: PinGit,
  allowance: AttributeAllowance,
) =>
  Effect.fn("identifyWorktree")(function* (worktree: WorktreeCreated) {
    const text = yield* listWorktreesWith(run)(worktree.commonDir)
    const entries = yield* Effect.fromResult(
      Result.mapError(decodeWorktreeList(text), undecodable(worktreeListArgs)),
    )
    const reading = yield* readDirectoryWith(run)(worktree.path)
    const directory = yield* directoryOf(reading)
    const entry = yield* Effect.fromResult(
      checkWorktree(worktree, entries, directory),
    )
    const site = { cwd: worktree.path, commonDir: worktree.commonDir }
    yield* checkAttributeSourcesWith(pinTo(worktree), allowance)(
      site,
      worktree.base,
    )
    return entry
  })
