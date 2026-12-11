// Dogfood-37 ruling 2 over real trees: Program's `pathChangesBetween`
// from a logged change's `to` to a fresh snapshot, then Features'
// comparison. A change that deleted `old.md` compares the same while the
// tree lacks it and differs once `old.md` is recreated; `docs/z.md`
// written again with the change's exact content after an intervening edit
// compares the same. Counterexamples: a deletion read as differs; content
// compared by mtime or presence. New behavior. The base run needs the
// stub of src/features/earlier-changes.ts that earlier-changes.test.ts
// names (`comparedChangeOf` returning the change with no paths; correction
// F5); with it every assertion is reached.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect } from "effect"
import { unlinkSync } from "node:fs"
import type { ChangeRecorded } from "../../src/domain/change-events.ts"
import type { Revision } from "../../src/domain/ids.ts"
import { comparedChangeOf } from "../../src/features/earlier-changes.ts"
import { pathChangesBetween } from "../../src/program/path-changes.ts"
import { snapshotNow } from "./back-up-repository-fixtures.ts"
import { changed } from "./change-steps.ts"
import { written } from "./change-real-fixtures.ts"
import { lastChangeAfter } from "./earlier-changes-steps.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"
import { afterImplement } from "./handoff-steps.ts"

/** The text `docs/z.md` holds after the change. */
const changedText = "z, as the change left it\n"

/**
 * Each of `change`'s paths and whether the tree of a fresh snapshot has
 * there what the change wrote.
 */
const comparedNow = (harness: Harness, change: ChangeRecorded) =>
  Effect.gen(function* () {
    const { path, gitDir, commonDir } = harness.worktree
    const git = harness.context.capabilities.handoffGit({
      path,
      gitDir,
      commonDir,
    })
    const tree: Revision = yield* snapshotNow(harness)
    const differing = yield* pathChangesBetween(git, change.to, tree)
    const compared = comparedChangeOf(
      change,
      Arr.map(differing, (each) => each.path),
    )
    return Arr.map(compared.paths, (each) => [
      each.changed.path,
      each.treeHasIt,
    ])
  })

/** Logs the files now in the worktree as a change. */
const logged = (harness: Harness) => lastChangeAfter(harness, changed(harness))

const realTrees = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    written(harness, "old.md", "Old notes.\n")
    written(harness, "docs/z.md", "z before\n")
    yield* logged(harness)
    unlinkSync(`${harness.worktree.path}/old.md`)
    written(harness, "docs/z.md", changedText)
    const change = yield* logged(harness)
    expect(Arr.map(change.paths, (each) => each.path)).toEqual([
      "docs/z.md",
      "old.md",
    ])
    expect(yield* comparedNow(harness, change)).toEqual([
      ["docs/z.md", true],
      ["old.md", true],
    ])
    written(harness, "old.md", "Old notes.\n")
    expect(yield* comparedNow(harness, change)).toEqual([
      ["docs/z.md", true],
      ["old.md", false],
    ])
    unlinkSync(`${harness.worktree.path}/old.md`)
    written(harness, "docs/z.md", "z edited in between\n")
    expect(yield* comparedNow(harness, change)).toEqual([
      ["docs/z.md", false],
      ["old.md", true],
    ])
    written(harness, "docs/z.md", changedText)
    expect(yield* comparedNow(harness, change)).toEqual([
      ["docs/z.md", true],
      ["old.md", true],
    ])
  })

describe("an earlier change compared with real trees (ruling 2)", () => {
  it.effect(
    "a deletion, a recreation and an identical rewrite",
    () => withHarness({ repository: true }, realTrees),
    repositoryHarnessMillis,
  )
})
