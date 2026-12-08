// C4 of dogfood-27 in process (coordinator ruling R2 (2); correction
// finding F5): with injected capabilities, the check's export is shown to
// exist when its directory's removal is asked for, after `CheckEnded` is
// committed; that removal is made to fail, or is interrupted, so the export
// stays; then an admitted `check --again` removes the leftover before it
// exports again, which a probe at export time sees, and leaves nothing of
// it. `cli-check-c8`'s probe is unchanged. Counterexamples: a removal asked
// for before `CheckEnded`; the leftover kept past the next export; cleanup
// dropped from `check --again`.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import { existsSync, readdirSync } from "node:fs"
import { CheckEnded } from "../../src/domain/check-events.ts"
import type { ExportTree } from "../../src/program/check-context.ts"
import { exportTreeWith } from "../../src/program/check-export.ts"
import { startGit } from "../../src/runtime/git.ts"
import {
  type RemoveTree,
  type TreeRemoval,
  TreeRemovalFailed,
} from "../../src/runtime/remove-tree.ts"
import { emptyHome } from "../runtime/git-repo.ts"
import { checkContextOf, checked, oneCommand } from "./check-harness.ts"
import { afterImplement } from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** The block both checks run: one command, `test`. */
const setting = Option.some(oneCommand())

/** What a removal saw when it was asked for. */
interface SeenAtRemoval {
  readonly path: string
  readonly exported: boolean
  readonly ended: ReadonlyArray<string>
}

/** The operations of the committed `CheckEnded` events, in log order. */
const endedOf = (harness: Harness) =>
  Effect.map(eventsOf(harness), (events) =>
    Arr.map(Arr.filter(events, Schema.is(CheckEnded)), (ended) => ended.opId),
  )

/**
 * A removal that records what it sees, the export's files and the log's
 * committed ends, then ends with `stop` and removes nothing.
 */
const stoppedRemoval =
  (
    harness: Harness,
    seen: Array<SeenAtRemoval>,
    stop: Effect.Effect<TreeRemoval>,
  ): RemoveTree =>
  (path) =>
    Effect.flatMap(Effect.orDie(endedOf(harness)), (ended) => {
      const tree = `${path}/tree`
      const exported =
        existsSync(tree) && Arr.isReadonlyArrayNonEmpty(readdirSync(tree))
      seen.push({ path, exported, ended })
      return stop
    })

/** The real export with a probe of whether `leftover` is there. */
const probedExport = (
  harness: Harness,
  leftover: () => string,
  atExport: Array<boolean>,
): ExportTree => {
  const exportTree = exportTreeWith(startGit)(emptyHome, harness.dir)
  return (identity, tree, prefix) =>
    Effect.suspend(() => {
      atExport.push(existsSync(leftover()))
      return exportTree(identity, tree, prefix)
    })
}

/**
 * The first check with its removal stopped by `stop`, then `check --again`;
 * returns the first check's exit.
 */
const leftThenCleaned = (harness: Harness, stop: Effect.Effect<TreeRemoval>) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const seen: Array<SeenAtRemoval> = []
    const removeTree = stoppedRemoval(harness, seen, stop)
    const first = yield* Effect.exit(
      checked(checkContextOf(harness, setting, { removeTree })),
    )
    const ended = yield* endedOf(harness)
    const opId = yield* Effect.fromOption(Arr.head(ended))
    const leftover = `${harness.dir}/checks/${opId}`
    expect(seen).toEqual([{ path: leftover, exported: true, ended: [opId] }])
    expect(existsSync(`${leftover}/tree`)).toBe(true)
    const atExport: Array<boolean> = []
    const exportTree = probedExport(harness, () => leftover, atExport)
    const again = yield* checked(
      checkContextOf(harness, setting, { exportTree }),
      true,
    )
    expect(again.outcome).toMatchObject({ _tag: "Passed" })
    expect(atExport).toEqual([false])
    expect(existsSync(leftover)).toBe(false)
    expect(yield* endedOf(harness)).toEqual([opId, again.opId])
    return { first, leftover }
  })

const removalFails = (harness: Harness) =>
  Effect.gen(function* () {
    const failed = new TreeRemovalFailed({ reason: "injected" })
    const run = yield* leftThenCleaned(harness, Effect.succeed(failed))
    expect(Exit.isSuccess(run.first)).toBe(true)
    expect(harness.warned).toContainEqual(
      `check directory not removed: ${run.leftover}`,
    )
  })

const removalInterrupted = (harness: Harness) =>
  Effect.gen(function* () {
    const run = yield* leftThenCleaned(harness, Effect.interrupt)
    expect(Exit.hasInterrupts(run.first)).toBe(true)
  })

describe("the export left by a stopped removal (C4, correction F5)", () => {
  it.effect(
    "exists after CheckEnded; a failed removal leaves it for --again",
    () => withHarness({ repository: true }, removalFails),
    repositoryHarnessMillis,
  )
  it.effect(
    "exists after CheckEnded; an interrupted removal leaves it for --again",
    () => withHarness({ repository: true }, removalInterrupted),
    repositoryHarnessMillis,
  )
})
