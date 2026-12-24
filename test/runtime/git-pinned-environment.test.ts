// The pinned runner against an inherited `GIT_DIR`, `GIT_WORK_TREE` and
// `GIT_COMMON_DIR`: it reads the recorded worktree, not a decoy, and its child
// process gets the three recorded values and no parent-only variable. Each
// case has an inherited-environment control that is fooled.
// Split from git-pinned.test.ts; its full header is in git-pinned.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { startGit } from "../../src/runtime/git.ts"
import { type RunGit } from "../../src/runtime/git-runners.ts"
import { gitWith, repositoryMillis, withRepo } from "./git-repo.ts"
import { withParentEnvironment } from "./parent-environment.ts"
import {
  type Setting,
  supervisorAndDecoy,
  readings,
  supervisorReadings,
  throughPinned,
} from "./git-pinned-fixtures.ts"

/** The control for the parent environment: git with this process's whole
 * environment. */
const inheritedGit: RunGit = (cwd, args) =>
  startGit({ cwd, args, env: process.env })

/** Runs `use` with GIT_DIR, GIT_WORK_TREE and GIT_COMMON_DIR naming the decoy,
 * and one parent-only variable. */
const underHostileParent = <A, E>(decoy: string, use: Effect.Effect<A, E>) =>
  withParentEnvironment(
    "GIT_DIR",
    `${decoy}/.git`,
    withParentEnvironment(
      "GIT_WORK_TREE",
      decoy,
      withParentEnvironment(
        "GIT_COMMON_DIR",
        `${decoy}/.git`,
        withParentEnvironment("TARLATAN_PARENT_ONLY", "leaked", use),
      ),
    ),
  )

/**
 * The readings through `run`, with the hostile parent environment set
 * before the setting is made and the runner built, so a runner that
 * copied the parent's environment when built would copy it too.
 */
const readUnderParent =
  (run: (setting: Setting) => RunGit) => (dir: string, owner: string) =>
    underHostileParent(
      `${dir}/decoy`,
      Effect.gen(function* () {
        const setting = yield* supervisorAndDecoy(dir, owner)
        return yield* readings(run(setting), setting)
      }),
    )

/** A shell alias that prints the environment git's child process got, each
 * variable ended by NUL so a value holding a newline stays whole. */
const printEnvironment = [
  "-c",
  "alias.environment=!/usr/bin/env -0",
  "environment",
]

/** The child's environment entries through `run`, under the hostile parent
 * environment from the start. */
const childEnvironment =
  (run: (setting: Setting) => RunGit) => (dir: string, owner: string) =>
    underHostileParent(
      `${dir}/decoy`,
      Effect.gen(function* () {
        const setting = yield* supervisorAndDecoy(dir, owner)
        const text = yield* gitWith(run(setting))(
          setting.recorded.path,
          ...printEnvironment,
        )
        return { setting, lines: text.split("\0") }
      }),
    )

/** Whether a line sets one of the three pinned variables. */
const isPinnedVariable = (line: string) =>
  line.startsWith("GIT_DIR=") ||
  line.startsWith("GIT_WORK_TREE=") ||
  line.startsWith("GIT_COMMON_DIR=")

/** Whether a line sets the variable only the parent environment has. */
const isParentOnly = (line: string) => line.startsWith("TARLATAN_PARENT_ONLY=")

const inheritedReadsDecoy = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const found = yield* readUnderParent(() => inheritedGit)(dir, owner)
    expect(found).toEqual({
      head: "refs/heads/main",
      where: "decoy",
      untracked: "only-in-decoy",
    })
  })

const pinnedReadsRecorded = (dir: string, owner: string) =>
  Effect.gen(function* () {
    expect(yield* readUnderParent(throughPinned)(dir, owner)).toEqual(
      supervisorReadings,
    )
  })

const inheritedChildLeaks = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const { lines } = yield* childEnvironment(() => inheritedGit)(dir, owner)
    expect(lines).toContain("TARLATAN_PARENT_ONLY=leaked")
  })

const pinnedChildRecorded = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const { setting, lines } = yield* childEnvironment(throughPinned)(
      dir,
      owner,
    )
    expect(lines.filter(isPinnedVariable).sort()).toEqual([
      `GIT_COMMON_DIR=${setting.recorded.commonDir}`,
      `GIT_DIR=${setting.recorded.gitDir}`,
      `GIT_WORK_TREE=${setting.recorded.path}`,
    ])
    expect(lines.filter(isParentOnly)).toEqual([])
  })

describe("an inherited GIT_DIR, GIT_WORK_TREE and GIT_COMMON_DIR", () => {
  it.effect(
    "control: the inherited runner reads the decoy",
    () => withRepo(inheritedReadsDecoy),
    repositoryMillis,
  )
  it.effect(
    "the pinned runner still reads the recorded worktree",
    () => withRepo(pinnedReadsRecorded),
    repositoryMillis,
  )
  it.effect(
    "control: the inherited runner's child sees the parent-only variable",
    () => withRepo(inheritedChildLeaks),
    repositoryMillis,
  )
  it.effect(
    "the pinned runner's child has the recorded values and no parent-only " +
      "variable",
    () => withRepo(pinnedChildRecorded),
    repositoryMillis,
  )
})
