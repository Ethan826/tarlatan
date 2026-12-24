// `TMPDIR` reaches a real git (dogfood-50, test fact 3): a command through
// the production clean runner, `cleanGit`, and one through the production
// pinned runner, `pinnedGitWith(startGit)`, each print the environment
// git's child process got through a shell alias given with `-c`, and it
// holds `TMPDIR` equal to `tmpdir()` when absolute and omits it otherwise.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { resolve } from "node:path"
import { pinnedGitWith } from "../../src/runtime/git-environment.ts"
import { startGit } from "../../src/runtime/git.ts"
import type { RunGit } from "../../src/runtime/git-runners.ts"
import {
  cleanRun,
  emptyHome,
  gitWith,
  repositoryMillis,
  withRepo,
} from "./git-repo.ts"
import { tmpdirLines } from "./git-temporary-directory-fixture.ts"

/**
 * A shell alias that prints the environment git's child process got, each
 * variable ended by NUL so a value holding a newline stays whole.
 */
const printEnvironment = [
  "-c",
  "alias.environment=!/usr/bin/env -0",
  "environment",
]

/** The `TMPDIR` entries of the environment git's child got through `run`. */
const temporaryLines = (run: RunGit, cwd: string) =>
  Effect.map(gitWith(run)(cwd, ...printEnvironment), (text) =>
    text.split("\0").filter((entry) => entry.startsWith("TMPDIR=")),
  )

const cleanSeesTemporary = (_dir: string, owner: string) =>
  Effect.gen(function* () {
    expect(yield* temporaryLines(cleanRun, owner)).toEqual(tmpdirLines())
  })

const pinnedSeesTemporary = (_dir: string, owner: string) =>
  Effect.gen(function* () {
    const gitDir = yield* gitWith(cleanRun)(
      owner,
      "rev-parse",
      "--absolute-git-dir",
    )
    const run = pinnedGitWith(startGit)(emptyHome)({
      path: resolve(owner),
      gitDir,
      commonDir: gitDir,
    })
    expect(yield* temporaryLines(run, owner)).toEqual(tmpdirLines())
  })

describe("a real git through the production runners", () => {
  it.effect(
    "the clean runner's git sees TMPDIR only for an absolute tmpdir()",
    () => withRepo(cleanSeesTemporary),
    repositoryMillis,
  )

  it.effect(
    "the pinned runner's git sees TMPDIR only for an absolute tmpdir()",
    () => withRepo(pinnedSeesTemporary),
    repositoryMillis,
  )
})
