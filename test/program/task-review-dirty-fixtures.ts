import { expect } from "@effect/vitest"
import { spawnSync } from "node:child_process"
import { TextEncoder } from "node:util"
import { pinnedGitEnvironment } from "../../src/runtime/git.ts"
import { emptyHome } from "../runtime/git-repo.ts"
import { type Harness } from "./session-harness.ts"

export const encoder = new TextEncoder()

/** The time this test's own git run may take, in milliseconds. */
export const ownGitMillis = 30_000

/**
 * This test's own `git diff` of the worktree against `base`, written out
 * here rather than taken from production's `trackedDiffArgs`, so a change
 * to those arguments cannot move the observed and the expected digests
 * together (review mx8dflux-faovhs, F2): the hook and monitor overrides,
 * then the net diff of the index and the working tree, binary included,
 * with no rename detection, external driver, text conversion or color.
 */
export const ownDiffArgs = (base: string) => [
  "-c",
  "core.hooksPath=/dev/null",
  "-c",
  "core.fsmonitor=false",
  "-c",
  "commit.gpgsign=false",
  "--no-optional-locks",
  "diff",
  "--binary",
  "--no-renames",
  "--no-ext-diff",
  "--no-textconv",
  "--no-color",
  base,
  "--",
]

/**
 * The tracked diff's bytes as this test's own git run prints them, never
 * decoded: Node's `spawnSync` with no encoding gives git's stdout as raw
 * bytes (test/program/raw-spawn-sync.d.ts).
 */
export const ownDiff = (harness: Harness) => {
  const run = spawnSync("git", ownDiffArgs(harness.base), {
    cwd: harness.worktree.path,
    env: pinnedGitEnvironment(emptyHome, harness.worktree),
    timeout: ownGitMillis,
  })
  expect(run.error).toBeUndefined()
  expect(run.status).toBe(0)
  return run.stdout
}
