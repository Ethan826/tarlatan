// Dogfood-37 rulings 2 and 4 through Program over a real repository. The
// two trees of a correction: after review 1, an accepted owner change
// edits `docs/progress.md`, so the reviewed tree and the correction's
// snapshot disagree there; the correction brief's earlier entry reflects
// the snapshot. Counterexample: the comparison against the reviewed tree.
// Pointer only: an earlier change whose patch file is gone after it was
// shown still renders its entry and the correction succeeds and launches
// (its exit is asserted a success, so a refusal fails at an expect, gate
// F2); the same
// missing patch on a window change still refuses `ChangePatchUnreadable`
// as in 0.3.6. Counterexample: the earlier section reading its patches.
// The first two are new behavior (at the base the section is absent); the
// last is a regression guard that passes at the base. None needs a stub.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Schema } from "effect"
import { unlinkSync } from "node:fs"
import { Roles } from "../../src/domain/roles.ts"
import { ChangePatchUnreadable } from "../../src/program/session-errors.ts"
import * as twoFindings from "../fixtures/clients/codex-review-two-findings.ts"
import { changed } from "./change-steps.ts"
import { written } from "./change-real-fixtures.ts"
import {
  briefAt,
  correctionWindowHeading,
  lastChangeAfter,
  listedOnce,
  listsEarlier,
  loggedEarlier,
  sectionOf,
} from "./earlier-changes-steps.ts"
import { afterImplement, corrected, reviewed } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"

const twoTrees = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const change = yield* loggedEarlier(harness)
    yield* reviewed(harness, twoFindings.codexReviewTwoFindings)
    written(harness, "docs/progress.md", "# Progress\n\nEdited after.\n")
    const after = yield* lastChangeAfter(harness, changed(harness))
    yield* corrected(harness)
    const brief = yield* briefAt(harness, Roles.Corrector, 0)
    expect(sectionOf(brief, correctionWindowHeading)).toContain(after.opId)
    expect(
      listsEarlier(brief, change, [
        ["AGENTS.md", true],
        ["docs/progress.md", false],
      ]),
    ).toEqual(listedOnce)
  })

const earlierPatchGone = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const change = yield* loggedEarlier(harness)
    yield* reviewed(harness, twoFindings.codexReviewTwoFindings)
    unlinkSync(change.patchFile)
    const launched = harness.client.launches.length
    const exit = yield* Effect.exit(corrected(harness))
    expect(Exit.isSuccess(exit)).toBe(true)
    expect(harness.client.launches.length).toBe(launched + 1)
    const brief = yield* briefAt(harness, Roles.Corrector, 0)
    expect(
      listsEarlier(brief, change, [
        ["AGENTS.md", true],
        ["docs/progress.md", true],
      ]),
    ).toEqual(listedOnce)
  })

const windowPatchGone = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const change = yield* loggedEarlier(harness)
    unlinkSync(change.patchFile)
    const failure = yield* Effect.flip(
      reviewed(harness, twoFindings.codexReviewTwoFindings),
    )
    expect(Schema.is(ChangePatchUnreadable)(failure)).toBe(true)
    expect(failure).toMatchObject({
      opId: change.opId,
      path: change.patchFile,
    })
    expect(harness.client.launches.length).toBe(1)
  })

describe("the trees and patches of earlier changes (dogfood-37)", () => {
  it.effect(
    "a correction compares with its snapshot, not the reviewed tree",
    () => withHarness({ repository: true }, twoTrees),
    repositoryHarnessMillis,
  )
  it.effect(
    "an earlier change's missing patch: entry rendered, launch goes on",
    () => withHarness({ repository: true }, earlierPatchGone),
    repositoryHarnessMillis,
  )
  it.effect(
    "guard: a window change's missing patch still refuses",
    () => withHarness({ repository: true }, windowPatchGone),
    repositoryHarnessMillis,
  )
})
