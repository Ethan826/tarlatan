// The pinned git runner against real repositories (design "Supervisor
// worktree" and "Git environment", E7; plan B11d). A supervisor worktree
// is added from the owner's repository and its identity recorded; then a
// decoy repository is planted where git's own discovery would find it.
// Each plant has a control through a runner that discovers (the clean
// runner, or the inherited one for the parent environment) and must reach
// the decoy, and a pinned run that must still read the recorded worktree.
// Three reads tell the repositories apart, one per pinned variable: HEAD
// (the worktree's own git directory, GIT_DIR), a common config key
// (GIT_COMMON_DIR) and the untracked files (the work tree, GIT_WORK_TREE).
// None of the reads is a `rev-parse`, and none writes to any repository.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { writeFileSync } from "node:fs"
import { type RunGit } from "../../src/runtime/git-runners.ts"
import { cleanRun, git, repositoryMillis, withRepo } from "./git-repo.ts"
import {
  type Setting,
  supervisorAndDecoy,
  readings,
  supervisorReadings,
  throughPinned,
} from "./git-pinned-fixtures.ts"

/** Plants a redirection after the identity is recorded. */
type Plant = (setting: Setting) => Effect.Effect<void, unknown>

/** The worktree's `.git` file now names the decoy's git directory. */
const dotGitFile: Plant = (setting) =>
  Effect.sync(() => {
    writeFileSync(
      `${setting.recorded.path}/.git`,
      `gitdir: ${setting.decoy}/.git\n`,
    )
  })

/** The worktree's `commondir` file now names the decoy's git directory. */
const commondirFile: Plant = (setting) =>
  Effect.sync(() => {
    writeFileSync(
      `${setting.recorded.gitDir}/commondir`,
      `${setting.decoy}/.git\n`,
    )
  })

/** The worktree's own `config.worktree` now sets `core.worktree` to the decoy.
 * */
const coreWorktree: Plant = (setting) =>
  Effect.andThen(
    git(setting.recorded.path, "config", "extensions.worktreeConfig", "true"),
    git(
      setting.recorded.path,
      "config",
      "--worktree",
      "core.worktree",
      setting.decoy,
    ),
  )

/** The three readings through `run` after `plant`. */
const readAfter =
  (plant: Plant, run: (setting: Setting) => RunGit) =>
  (dir: string, owner: string) =>
    Effect.gen(function* () {
      const setting = yield* supervisorAndDecoy(dir, owner)
      yield* plant(setting)
      return yield* readings(run(setting), setting)
    })

const throughClean = () => cleanRun

/** A test that `plant` read through `run` gives `expected`. */
const reads =
  (plant: Plant, run: (setting: Setting) => RunGit, expected: object) => () =>
    withRepo((dir, owner) =>
      Effect.gen(function* () {
        expect(yield* readAfter(plant, run)(dir, owner)).toEqual(expected)
      }),
    )

describe(
  "the pinned runner reads the recorded worktree after a " + "redirection",
  () => {
    it.effect(
      "control: with the .git file naming the decoy, the clean runner reads " +
        "the decoy's HEAD and config",
      reads(dotGitFile, throughClean, {
        head: "refs/heads/main",
        where: "decoy",
        untracked: "only-in-supervisor",
      }),
      repositoryMillis,
    )
    it.effect(
      "with the .git file naming the decoy, the pinned runner reads the " +
        "recorded worktree",
      reads(dotGitFile, throughPinned, supervisorReadings),
      repositoryMillis,
    )
    it.effect(
      "control: with commondir naming the decoy, the clean runner reads the " +
        "decoy's config",
      reads(commondirFile, throughClean, {
        ...supervisorReadings,
        where: "decoy",
      }),
      repositoryMillis,
    )
    it.effect(
      "with commondir naming the decoy, the pinned runner reads the recorded " +
        "config",
      reads(commondirFile, throughPinned, supervisorReadings),
      repositoryMillis,
    )
    it.effect(
      "control: with core.worktree naming the decoy, the clean runner reads " +
        "the decoy's files",
      reads(coreWorktree, throughClean, {
        ...supervisorReadings,
        untracked: "only-in-decoy",
      }),
      repositoryMillis,
    )
    it.effect(
      "with core.worktree naming the decoy, the pinned runner reads the " +
        "recorded work tree",
      reads(coreWorktree, throughPinned, supervisorReadings),
      repositoryMillis,
    )
  },
)
