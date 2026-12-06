// Slice D's adversarial example through Program (dogfood-22 owner ruling
// 14): `implement`, a hand edit, `review` is refused with `Drift`; once `tl
// change` logs the edit, `review` runs and its start is the change's `to`.
// After a review, a hand edit and `tl change`, `correct`, the re-review
// after an overrule and `close --finished` are each refused with
// `TreeChanged` alone, decided on the real snapshot, which they took
// (slice E's accepted set changes these).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option } from "effect"
import { writeFileSync } from "node:fs"
import * as twoFindings from "../fixtures/clients/codex-review-two-findings.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import {
  attestedClose,
  attestedCorrect,
  attestedReview,
} from "./handoff-commands.ts"
import {
  afterClean,
  afterFindings,
  afterImplement,
  commandOfCall,
  reviewed,
} from "./handoff-steps.ts"
import { changed } from "./change-steps.ts"
import { keptOf } from "./back-up-repository-fixtures.ts"
import { overruled } from "./rulings-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { refusedFor } from "./session-steps.ts"

/** Writes a hand edit to the tracked `greeting.txt`. */
const handEdit = (harness: Harness) => {
  writeFileSync(
    `${harness.worktree.path}/greeting.txt`,
    "Fixed by the owner.\n",
  )
}

/** How many snapshots the handoff's git has written so far. */
const snapshotsWritten = (harness: Harness) =>
  Arr.length(
    Arr.filter(
      harness.gitCalls,
      (call) => commandOfCall(call)[0] === "write-tree",
    ),
  )

const reviewAfterChange = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    handEdit(harness)
    yield* refusedFor(harness, attestedReview(harness), ["Drift"])
    const logged = yield* changed(harness)
    const recorded = yield* reviewed(harness, codexReviewClean)
    const start = yield* keptOf(harness, "start", Option.some(recorded.opId))
    expect(start.tree).toBe(logged.to)
  })

/**
 * After `setup`, a hand edit logged with `tl change`, then `command` is
 * refused with `TreeChanged` alone, having taken its real snapshot.
 */
const treeChangedAlone =
  (
    setup: (harness: Harness) => Effect.Effect<unknown, unknown>,
    command: (harness: Harness) => Effect.Effect<unknown, unknown>,
  ) =>
  (harness: Harness) =>
    Effect.gen(function* () {
      yield* setup(harness)
      handEdit(harness)
      yield* changed(harness)
      const before = snapshotsWritten(harness)
      yield* refusedFor(harness, command(harness), ["TreeChanged"])
      expect(snapshotsWritten(harness)).toBeGreaterThan(before)
    })

/** A review asking for two changes, one of them overruled. */
const overruledReview = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* reviewed(harness, twoFindings.codexReviewTwoFindings)
    yield* overruled(harness, "F1", "The period is optional.")
  })

describe("slice D's adversarial example", () => {
  it.effect(
    "implement, hand edit, review is Drift; after tl change review runs " +
      "on the change's tree",
    () => withHarness({ repository: true }, reviewAfterChange),
    repositoryHarnessMillis,
  )
  it.effect(
    "a change after a review refuses correct with TreeChanged alone",
    () =>
      withHarness(
        { repository: true },
        treeChangedAlone(afterFindings, attestedCorrect),
      ),
    repositoryHarnessMillis,
  )
  it.effect(
    "a change after a review refuses the re-review with TreeChanged alone",
    () =>
      withHarness(
        { repository: true },
        treeChangedAlone(overruledReview, attestedReview),
      ),
    repositoryHarnessMillis,
  )
  it.effect(
    "a change after a review refuses close --finished with TreeChanged " +
      "alone",
    () =>
      withHarness(
        { repository: true },
        treeChangedAlone(afterClean, attestedClose),
      ),
    repositoryHarnessMillis,
  )
})
