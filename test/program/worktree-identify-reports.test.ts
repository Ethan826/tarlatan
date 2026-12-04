// The startup check end to end (design "Supervisor worktree", "Startup
// check"; plan B11a and owner rulings 4 and 5 on it): git lists the
// worktrees, Runtime reads the directory, Format decodes and Features
// decides. Each test makes its own repository and worktree, and every git
// command runs through the clean runner (plan B11b).

// The startup check end to end (design "Supervisor worktree", "Startup
// check"; plan B11a and owner rulings 4 and 5 on it): git lists the
// worktrees, Runtime reads the directory, Format decodes and Features
// decides. It passes for the created worktree, including one whose path has
// a newline, and reports an unlocked worktree, a switched branch, a detached
// HEAD and a retired path. Each test makes its own repository and worktree,
// and every git command runs through the clean runner (plan B11b).
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { WorktreeConditions } from "../../src/domain/worktree.ts"
import { git, repositoryMillis, withRepo } from "../runtime/git-repo.ts"
import {
  identifyWorktree,
  createdAt,
  created,
  failedWith,
} from "./worktree-identify-fixtures.ts"

const passesForCreated = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const worktree = yield* created(dir, owner)
    const entry = yield* identifyWorktree(worktree)
    expect(entry.path).toBe(worktree.path)
    expect(entry.branch).toEqual(Option.some("refs/heads/tarlatan/t"))
    expect(entry.lock).toEqual(Option.some({ reason: Option.some("tarlatan") }))
  })

const reportsUnlocked = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const worktree = yield* created(dir, owner)
    yield* git(owner, "worktree", "unlock", worktree.path)
    expect(yield* Effect.flip(identifyWorktree(worktree))).toEqual(
      failedWith(worktree)(WorktreeConditions.Locked),
    )
  })

const reportsOtherBranch = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const worktree = yield* created(dir, owner)
    yield* git(worktree.path, "switch", "--quiet", "-c", "other")
    expect(yield* Effect.flip(identifyWorktree(worktree))).toEqual(
      failedWith(worktree)(WorktreeConditions.OnBranch),
    )
  })

const reportsDetached = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const worktree = yield* created(dir, owner)
    yield* git(worktree.path, "switch", "--quiet", "--detach")
    expect(yield* Effect.flip(identifyWorktree(worktree))).toEqual(
      failedWith(worktree)(WorktreeConditions.OnBranch),
    )
  })

const reportsRetired = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const worktree = yield* created(dir, owner)
    yield* git(owner, "worktree", "unlock", worktree.path)
    yield* git(owner, "worktree", "remove", worktree.path)
    expect(yield* Effect.flip(identifyWorktree(worktree))).toEqual(
      failedWith(worktree)(WorktreeConditions.Listed),
    )
  })

const passesWithNewlineInPath = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const worktree = yield* createdAt(owner, `${dir}/work\ntree`)
    expect(worktree.path).toContain("\n")
    const entry = yield* identifyWorktree(worktree)
    expect(entry.path).toBe(worktree.path)
    expect(entry.branch).toEqual(Option.some("refs/heads/tarlatan/t"))
  })

describe("identifyWorktree (startup check)", () => {
  it.effect(
    "passes for the created worktree",
    () => withRepo(passesForCreated),
    repositoryMillis,
  )
  it.effect(
    "reports an unlocked worktree",
    () => withRepo(reportsUnlocked),
    repositoryMillis,
  )
  it.effect(
    "reports a worktree switched to a different branch",
    () => withRepo(reportsOtherBranch),
    repositoryMillis,
  )
  it.effect(
    "reports a detached worktree as not on the branch",
    () => withRepo(reportsDetached),
    repositoryMillis,
  )
  it.effect(
    "reports a missing path after the owner retires the worktree",
    () => withRepo(reportsRetired),
    repositoryMillis,
  )
  it.effect(
    "passes for a worktree whose path contains a newline",
    () => withRepo(passesWithNewlineInPath),
    repositoryMillis,
  )
})
