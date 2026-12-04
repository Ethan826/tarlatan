// Shared steps of the `createWorktree` and `identifyWorktree` tests: the
// worktree program over an empty home, the creation time, a created worktree
// and a failure with a given cause.
// Split from worktree.test.ts; its full header is in
// worktree-identify-reports.test.ts.
import { Option } from "effect"
import type { WorktreeCreated } from "../../src/domain/events.ts"
import { WorktreeCheckFailed } from "../../src/domain/worktree.ts"
import type { WorktreeCondition } from "../../src/domain/worktree.ts"
import { worktreeProgram } from "../../src/program/worktree.ts"
import { emptyHome } from "../runtime/git-repo.ts"

/** The production entry points over this file's empty home. */
export const { createWorktree, identifyWorktree } = worktreeProgram(emptyHome)

export const createdAt = (owner: string, path: string) =>
  createWorktree({
    ownerCheckout: owner,
    path,
    name: "t",
    start: Option.none(),
  })

export const created = (dir: string, owner: string) =>
  createdAt(owner, `${dir}/worktree`)

export const failedWith =
  (worktree: WorktreeCreated) =>
  (...failed: [WorktreeCondition, ...Array<WorktreeCondition>]) =>
    new WorktreeCheckFailed({
      path: worktree.path,
      branch: worktree.branch,
      failed,
    })
