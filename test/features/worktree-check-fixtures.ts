// Shared values of the worktree-check tests: a recorded identity, directory
// stats and listings, and the failures a read can report.
import { Option, Result } from "effect"
import {
  IdentityNoRepository,
  IdentityPrinted,
  WorktreeCheckFailed,
} from "../../src/domain/worktree.ts"
import type {
  WorktreeDirectory,
  WorktreeEntry,
  WorktreeCondition,
} from "../../src/domain/worktree.ts"
import { checkWorktree } from "../../src/features/worktree-check.ts"

export const recorded = {
  path: "/state/worktree",
  branch: "tarlatan/x",
  gitDir: "/repo/owner/.git/worktrees/worktree",
  commonDir: "/repo/owner/.git",
}

/** What `stat` reports for a directory, and for a file. */
export const directoryStat = Option.some({ directory: true })

/** An identity command that exited as it does where git sees no repository. */
export const noRepository = new IdentityNoRepository({
  exitCode: 128,
  stderr: "fatal: not a git repository",
})

/** A directory whose identity commands printed `gitDir` and `commonDir`. */
export const directoryPrinting = (
  gitDir: string,
  commonDir: string,
): WorktreeDirectory => ({
  stat: directoryStat,
  identity: Option.some({
    gitDir: new IdentityPrinted({ path: gitDir }),
    commonDir: new IdentityPrinted({ path: commonDir }),
  }),
})

/** Nothing at the path: no stat result and no identity reads. */
export const gone: WorktreeDirectory = {
  stat: Option.none(),
  identity: Option.none(),
}

export const present = directoryPrinting(recorded.gitDir, recorded.commonDir)

export const check = (
  entries: ReadonlyArray<WorktreeEntry>,
  directory: WorktreeDirectory = present,
) => checkWorktree(recorded, entries, directory)

export const entry = (overrides: Partial<WorktreeEntry>): WorktreeEntry => ({
  path: recorded.path,
  head: Option.none(),
  branch: Option.some("refs/heads/tarlatan/x"),
  detached: false,
  bare: false,
  lock: Option.some({ reason: Option.some("tarlatan") }),
  ...overrides,
})

export const owner = entry({
  path: "/repo/owner",
  branch: Option.some("refs/heads/main"),
  lock: Option.none(),
})

export const failedWith = (
  ...failed: [WorktreeCondition, ...Array<WorktreeCondition>]
) =>
  Result.fail(
    new WorktreeCheckFailed({
      path: recorded.path,
      branch: recorded.branch,
      failed,
    }),
  )
