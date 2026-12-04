// Creating the supervisor worktree with an injected runner (design
// "Supervisor worktree", "Creation"; plan B11a and owner rulings 1 and 3
// on it): each test wraps the clean runner (plan B11b, R8) to alter one
// command's output, to act just before one command runs, or to record the
// commands. Each test makes its own repository in a temporary directory.

// Creating the supervisor worktree with an injected runner (design
// "Supervisor worktree", "Creation"; plan B11a and owner rulings 1 and 3
// on it): each test wraps the clean runner (plan B11b, R8) to alter one
// command's output, to act just before one command runs, or to record the
// commands. Creation fails when the top level is not the requested path or
// HEAD is not `refs/heads/tarlatan/<name>`, and keeps git's args, exit code
// and stderr when a race defeats the branch precheck. Each test makes its
// own repository in a temporary directory.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import { existsSync, realpathSync } from "node:fs"
import { noAttributeAllowance } from "../../src/domain/attribute-allowance.ts"
import {
  GitCommandFailed,
  WorktreeNotAsCreated,
} from "../../src/domain/worktree-errors.ts"
import { createWorktreeWith } from "../../src/program/worktree.ts"
import type { GitOutput, RunGit } from "../../src/runtime/git-runners.ts"
import { revParseArgs } from "../../src/runtime/worktree.ts"
import { cleanRun, repositoryMillis, withRepo } from "../runtime/git-repo.ts"
import { request } from "./worktree-create-runner-fixtures.ts"

/**
 * The clean runner, with the stdout of the command `args` replaced by `stdout`.
 */
const overriding =
  (args: ReadonlyArray<string>, stdout: string): RunGit =>
  (cwd, called) =>
    Effect.map(cleanRun(cwd, called), (output) =>
      called.join(" ") === args.join(" ") ? { ...output, stdout } : output,
    )

/**
 * The clean runner, which first creates `tarlatan/t` in `owner` when
 * `worktree add` is called, and keeps that command's args and output in
 * `added`.
 */
const racingBranch =
  (
    owner: string,
    added: Array<{
      readonly args: ReadonlyArray<string>
      readonly output: GitOutput
    }>,
  ): RunGit =>
  (cwd, called) =>
    called[0] === "worktree" && called[1] === "add"
      ? Effect.tap(
          Effect.andThen(
            cleanRun(owner, ["branch", "tarlatan/t"]),
            cleanRun(cwd, called),
          ),
          (output) =>
            Effect.sync(() => {
              added.push({ args: called, output })
            }),
        )
      : cleanRun(cwd, called)

const refusesOtherToplevel = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const path = `${dir}/worktree`
    const create = createWorktreeWith(
      overriding(revParseArgs.toplevel, `${dir}\n`),
      noAttributeAllowance,
    )
    const refused = yield* Effect.flip(create(request(owner, path)))
    expect(refused).toEqual(
      new WorktreeNotAsCreated({
        requestedPath: realpathSync(path),
        toplevel: dir,
        expectedRef: "refs/heads/tarlatan/t",
        headRef: "refs/heads/tarlatan/t",
      }),
    )
    expect(existsSync(path)).toBe(true)
  })

const refusesOtherHead = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const path = `${dir}/worktree`
    const create = createWorktreeWith(
      overriding(revParseArgs.headRef, "refs/heads/main\n"),
      noAttributeAllowance,
    )
    const refused = yield* Effect.flip(create(request(owner, path)))
    expect(refused).toEqual(
      new WorktreeNotAsCreated({
        requestedPath: realpathSync(path),
        toplevel: realpathSync(path),
        expectedRef: "refs/heads/tarlatan/t",
        headRef: "refs/heads/main",
      }),
    )
  })

const raceKeepsGitDetails = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const path = `${dir}/worktree`
    const added: Array<{
      readonly args: ReadonlyArray<string>
      readonly output: GitOutput
    }> = []
    const refused = yield* Effect.flip(
      createWorktreeWith(
        racingBranch(owner, added),
        noAttributeAllowance,
      )(request(owner, path)),
    )
    expect(added.length).toBe(1)
    const ran = Option.fromNullishOr(added[0])
    const failed = Schema.is(GitCommandFailed)(refused)
      ? Option.some(refused)
      : Option.none()
    expect(Option.isSome(failed)).toBe(true)
    expect(Option.map(failed, (each) => each.args)).toEqual(
      Option.map(ran, (each) => each.args),
    )
    expect(Option.map(failed, (each) => each.args.slice(0, 2))).toEqual(
      Option.some(["worktree", "add"]),
    )
    expect(Option.map(failed, (each) => each.args.includes(path))).toEqual(
      Option.some(true),
    )
    expect(Option.flatMap(failed, (each) => each.exitCode)).toEqual(
      Option.map(ran, (each) => each.output.exitCode),
    )
    expect(
      Option.exists(
        Option.flatMap(failed, (each) => each.exitCode),
        (code) => code !== 0,
      ),
    ).toBe(true)
    expect(Option.map(failed, (each) => each.stderr)).toEqual(
      Option.map(ran, (each) => each.output.stderr),
    )
    expect(Option.exists(failed, (each) => each.stderr !== "")).toBe(true)
  })

describe("createWorktree over an injected runner", () => {
  it.effect(
    "fails when the top level is not the requested path, and leaves the " +
      "worktree",
    () => withRepo(refusesOtherToplevel),
    repositoryMillis,
  )
  it.effect(
    "fails when HEAD is not refs/heads/tarlatan/<name>",
    () => withRepo(refusesOtherHead),
    repositoryMillis,
  )
  it.effect(
    "keeps git's args, exit code and stderr when a race defeats the " +
      "branch precheck",
    () => withRepo(raceKeepsGitDetails),
    repositoryMillis,
  )
})
