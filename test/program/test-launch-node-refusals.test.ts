// A test launch refuses when no Node is on the client environment or one is
// found in the worktree, including by its `/System/Volumes/Data` spelling or
// through a relative PATH entry.
import { describe, it } from "@effect/vitest"
import { Effect } from "effect"
import { existsSync, realpathSync } from "node:fs"
import {
  NodeUnusable,
  TestLaunchPathRefused,
} from "../../src/domain/test-commands.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { directory, executable, neverCalled } from "./test-launch-fixtures.ts"
import { implementWith, refusedWith } from "./test-launch-refusals-fixtures.ts"

const refusesNoNode = (harness: Harness) =>
  Effect.gen(function* () {
    const exit = yield* implementWith(harness, {
      path: () => "/nonexistent-tarlatan",
      version: neverCalled,
    })
    refusedWith(
      harness,
      exit,
      new NodeUnusable({
        reason: "no node is on the client environment's PATH",
      }),
    )
  })

/**
 * A Node under the worktree is refused before it is run: the version read dies
 * if called (review finding F1).
 */
const refusesNodeInWorktree = (harness: Harness) =>
  Effect.gen(function* () {
    const worktreeBin = directory(`${directory(harness.worktree.path)}/bin`)
    executable(`${worktreeBin}/node`)
    const exit = yield* implementWith(harness, {
      path: () => worktreeBin,
      version: neverCalled,
    })
    const path = realpathSync(`${worktreeBin}/node`)
    refusedWith(
      harness,
      exit,
      new TestLaunchPathRefused({
        role: "Node",
        path,
        reason: "lies in the worktree",
      }),
    )
  })

/** macOS's alias of the root volume's firmlinked directories. */
const dataVolume = "/System/Volumes/Data"

/**
 * PATH names the worktree's `bin` by its `/System/Volumes/Data` spelling,
 * which the real-path walk keeps as written: the Node found there has the
 * worktree as a parent by device and inode, and is refused before it is
 * run (owner's ruling R2, correction 4, F1). Where the alias does not
 * exist, as on Linux, the PATH entry names nothing, so no Node is found.
 */
const refusesNodeInWorktreeByDataAlias = (harness: Harness) =>
  Effect.gen(function* () {
    const worktreeBin = realpathSync(
      directory(`${directory(harness.worktree.path)}/bin`),
    )
    executable(`${worktreeBin}/node`)
    const aliasBin = `${dataVolume}${worktreeBin}`
    const exit = yield* implementWith(harness, {
      path: () => aliasBin,
      version: neverCalled,
    })
    const expected = existsSync(`${aliasBin}/node`)
      ? new TestLaunchPathRefused({
          role: "Node",
          path: `${aliasBin}/node`,
          reason: "lies in the worktree",
        })
      : new NodeUnusable({
          reason: "no node is on the client environment's PATH",
        })
    refusedWith(harness, exit, expected)
  })

/**
 * A relative PATH entry resolved from tarlatan's working directory, here
 * the worktree, finds a Node there, which is refused before it is run
 * (correction 3, F3).
 */
const refusesRelativeNodeInWorktree = (harness: Harness) =>
  Effect.gen(function* () {
    const worktree = directory(harness.worktree.path)
    executable(`${directory(`${worktree}/bin`)}/node`)
    const exit = yield* implementWith(harness, {
      path: () => "bin",
      workingDirectory: worktree,
      version: neverCalled,
    })
    const path = realpathSync(`${worktree}/bin/node`)
    refusedWith(
      harness,
      exit,
      new TestLaunchPathRefused({
        role: "Node",
        path,
        reason: "lies in the worktree",
      }),
    )
  })

describe("Node, tl-test.ts and tarlatan's root (ruling 4)", () => {
  it.effect("refuses when no node is on the client environment's PATH", () =>
    withHarness({}, refusesNoNode),
  )
  it.effect("refuses a Node under the worktree without running it", () =>
    withHarness({}, refusesNodeInWorktree),
  )
  it.effect(
    "refuses a Node under the worktree's /System/Volumes/Data spelling " +
      "without running it (correction 4, F1)",
    () => withHarness({}, refusesNodeInWorktreeByDataAlias),
  )
  it.effect(
    "refuses a Node a relative PATH entry finds in the worktree, without " +
      "running it (correction 3, F3)",
    () => withHarness({}, refusesRelativeNodeInWorktree),
  )
})
