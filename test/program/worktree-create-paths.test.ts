// `createWorktree` over an injected runner: an unsearchable parent fails, a
// relative or dash-prefixed path is refused before git runs, and an absolute
// path whose last segment starts with a dash is created.
// Split from worktree-create-runner.test.ts; its full header is in
// worktree-create-refusals.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import { existsSync, mkdirSync, realpathSync } from "node:fs"
import { noAttributeAllowance } from "../../src/domain/attribute-allowance.ts"
import {
  PathUnreadable,
  WorktreePathNotAbsolute,
} from "../../src/domain/worktree-errors.ts"
import { createWorktreeWith } from "../../src/program/worktree.ts"
import type { RunGit } from "../../src/runtime/git-runners.ts"
import {
  cleanRun,
  git,
  repositoryMillis,
  withRepo,
  withUnsearchable,
} from "../runtime/git-repo.ts"
import { request } from "./worktree-create-runner-fixtures.ts"

/** The clean runner, which first appends each command's args to `calls`. */
const recording =
  (calls: Array<ReadonlyArray<string>>): RunGit =>
  (cwd, args) =>
    Effect.andThen(
      Effect.sync(() => {
        calls.push(args)
      }),
      cleanRun(cwd, args),
    )

/** Whether a recorded command is `git worktree add`. */
const isAdd = (args: ReadonlyArray<string>) =>
  args[0] === "worktree" && args[1] === "add"

/**
 * The path and reason of a `PathUnreadable` failure; none for any other
 * failure.
 */
const unreadable = (failure: unknown) =>
  Schema.is(PathUnreadable)(failure)
    ? Option.some({ path: failure.path, reason: failure.reason })
    : Option.none()

const unreadablePathRefused = (dir: string, owner: string) =>
  Effect.gen(function* () {
    mkdirSync(`${dir}/locked`)
    const path = `${dir}/locked/worktree`
    const calls: Array<ReadonlyArray<string>> = []
    const create = createWorktreeWith(recording(calls), noAttributeAllowance)
    const refused = yield* withUnsearchable(
      `${dir}/locked`,
      Effect.flip(create(request(owner, path))),
    )
    expect(Option.map(unreadable(refused), (failure) => failure.path)).toEqual(
      Option.some(path),
    )
    expect(
      Option.map(unreadable(refused), (failure) => failure.reason),
    ).toEqual(Option.some(expect.stringContaining("EACCES")))
    expect(calls.filter(isAdd)).toEqual([])
    expect(existsSync(path)).toBe(false)
  })

const notAbsoluteRefused = (path: string) => (_dir: string, owner: string) =>
  Effect.gen(function* () {
    const calls: Array<ReadonlyArray<string>> = []
    const refused = yield* Effect.flip(
      createWorktreeWith(
        recording(calls),
        noAttributeAllowance,
      )(request(owner, path)),
    )
    expect(refused).toEqual(new WorktreePathNotAbsolute({ path }))
    expect(calls).toEqual([])
    expect(existsSync(`${owner}/${path}`)).toBe(false)
    expect(yield* git(owner, "branch", "--list", "tarlatan/*")).toBe("")
  })

const createdWithDashSegment = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const path = `${dir}/-worktree`
    const calls: Array<ReadonlyArray<string>> = []
    const created = yield* createWorktreeWith(
      recording(calls),
      noAttributeAllowance,
    )(request(owner, path))
    expect(created.path).toBe(realpathSync(path))
    expect(yield* git(path, "symbolic-ref", "HEAD")).toBe(
      "refs/heads/tarlatan/t",
    )
    const added = calls.filter(isAdd)
    expect(added.map((args) => args.slice(-3, -1))).toEqual([["--", path]])
  })

describe("createWorktree over an injected runner", () => {
  it.effect(
    "fails with PathUnreadable under an unsearchable parent and never " +
      "runs the add",
    () => withRepo(unreadablePathRefused),
    repositoryMillis,
  )
  it.effect(
    "refuses a relative path before running git",
    () => withRepo(notAbsoluteRefused("worktree")),
    repositoryMillis,
  )
  it.effect(
    "refuses a dash-prefixed path before running git",
    () => withRepo(notAbsoluteRefused("-worktree")),
    repositoryMillis,
  )
  it.effect(
    "creates an absolute path whose last segment starts with a dash, after --",
    () => withRepo(createdWithDashSegment),
    repositoryMillis,
  )
})
