// The launch's temporary directory: left with a warning when its identity
// changed, otherwise removed, with one warning line per failure.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs"
import { removedScratch } from "../../src/program/test-scratch-removal.ts"
import { makeTemporaryDirectory } from "../../src/runtime/test-launch-files.ts"
import { TreeRemovalFailed } from "../../src/runtime/remove-tree.ts"
import { basename } from "node:path"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"

/**
 * A scratch directory with its `removed` directory under the harness's
 * directory.
 */
const scratchOf = (harness: Harness) => {
  const scratch = `${harness.dir}/scratch`
  mkdirSync(scratch)
  mkdirSync(`${scratch}/removed`)
  return scratch
}

const leftWhenReplaced = (harness: Harness) =>
  Effect.gen(function* () {
    const scratch = scratchOf(harness)
    const made = yield* makeTemporaryDirectory(scratch, "s.op.")
    // The replacement is made while the original still exists, so their
    // inodes differ on every filesystem (Linux reuses a freed inode at once).
    const replacement = `${scratch}/replacement`
    mkdirSync(replacement)
    rmSync(made.path, { recursive: true, force: true })
    renameSync(replacement, made.path)
    yield* removedScratch(harness.context, scratch, made)
    expect(existsSync(made.path)).toBe(true)
    expect(readdirSync(`${scratch}/removed`)).toEqual([])
    expect(harness.warned).toEqual([
      `tarlatan: left ${made.path} in place: it is not the directory ` +
        `this launch made`,
    ])
  })

const removedWhenSame = (harness: Harness) =>
  Effect.gen(function* () {
    const scratch = scratchOf(harness)
    const made = yield* makeTemporaryDirectory(scratch, "s.op.")
    mkdirSync(`${made.path}/inside`)
    yield* removedScratch(harness.context, scratch, made)
    expect(existsSync(made.path)).toBe(false)
    expect(readdirSync(`${scratch}/removed`)).toEqual([])
    expect(harness.warned).toEqual([])
  })

/** A removal that fails with a multi-line traceback, as Python prints one. */
const failingRemoval = () =>
  Effect.succeed(
    new TreeRemovalFailed({
      reason:
        "1: Traceback (most recent call last):\n  File x\n" +
        "PermissionError: denied",
    }),
  )

const oneLineWhenRemovalFails = (harness: Harness) =>
  Effect.gen(function* () {
    const scratch = scratchOf(harness)
    const made = yield* makeTemporaryDirectory(scratch, "s.op.")
    const context = {
      ...harness.context,
      capabilities: {
        ...harness.context.capabilities,
        removeTree: failingRemoval,
      },
    }
    yield* removedScratch(context, scratch, made)
    expect(harness.warned).toEqual([
      `tarlatan: could not remove ${scratch}/removed/` +
        `${basename(made.path)}: 1: Traceback (most recent call last): ` +
        `File x PermissionError: denied`,
    ])
    expect(harness.warned.join("\n").split("\n")).toHaveLength(1)
  })

describe("the temporary directory (rulings 3 and 8; owner's check)", () => {
  it.effect(
    "is left, with a warning, when its device and inode changed before " +
      "the rename",
    () => withHarness({}, leftWhenReplaced),
  )
  it.effect("is renamed aside and removed when it is the directory made", () =>
    withHarness({}, removedWhenSame),
  )
  it.effect(
    "gives one warning line when the removal fails with a multi-line " +
      "reason (review finding F7)",
    () => withHarness({}, oneLineWhenRemovalFails),
  )
})
