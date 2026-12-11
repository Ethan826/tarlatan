// Dogfood-37 ruling 6 through Program over a real repository: a change
// logged before review 1 that wrote 2,400 paths fits review 1's brief,
// which lists them in its changed paths and its window, but its earlier
// section takes the correction's brief past the limit with every window
// patch a pointer (there is none), so `correct` refuses `BriefTooLarge`
// before batch I: with no waiver armed the log is unchanged and nothing
// launches. Counterexample: the earlier section truncated or dropped to
// fit. New behavior; needs no base stub (at the base the correction's
// brief has no such section and launches).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import { mkdirSync, writeFileSync } from "node:fs"
import { Intended } from "../../src/domain/events.ts"
import { maxBriefBytes } from "../../src/domain/task-review.ts"
import { BriefTooLarge } from "../../src/program/session-errors.ts"
import * as twoFindings from "../fixtures/clients/codex-review-two-findings.ts"
import { changed, fakeChangeGit, freshPatchScript } from "./change-steps.ts"
import { afterImplement, corrected, reviewed } from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"

/** How many paths the earlier change writes. */
const pathCount = 2_400

/** Writes `pathCount` small files under `f/` and logs them, small patch. */
const manyPathsLogged = (harness: Harness) =>
  Effect.suspend(() => {
    mkdirSync(`${harness.worktree.path}/f`)
    for (const index of Arr.makeBy(pathCount, (each) => each))
      writeFileSync(
        `${harness.worktree.path}/f/p-${String(index).padStart(4, "0")}.txt`,
        `${String(index)}\n`,
      )
    return changed(harness, Option.some(fakeChangeGit([], freshPatchScript())))
  })

const refusesTooLarge = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* manyPathsLogged(harness)
    yield* reviewed(harness, twoFindings.codexReviewTwoFindings)
    const before = yield* eventsOf(harness)
    const launches = harness.client.launches.length
    const exit = yield* Effect.exit(corrected(harness))
    expect(Exit.isFailure(exit)).toBe(true)
    const error = Option.getOrUndefined(Exit.findErrorOption(exit))
    expect(Schema.is(BriefTooLarge)(error)).toBe(true)
    expect(error).toMatchObject({ limit: maxBriefBytes })
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(Arr.filter(before, Schema.is(Intended))).toHaveLength(2)
    expect(harness.client.launches.length).toBe(launches)
  })

describe("an earlier section past the limit (dogfood-37 ruling 6)", () => {
  it.effect(
    "refuses BriefTooLarge before batch I, the log unchanged",
    () => withHarness({ repository: true }, refusesTooLarge),
    repositoryHarnessMillis,
  )
})
