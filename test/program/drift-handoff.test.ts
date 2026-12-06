// Drift on re-review and `close --finished` through Program (dogfood-22
// owner rulings 5 and 6, F1, F8; F4 of review mxbo0bws-gnuxa2): a tracked
// hand edit after a correction refuses the re-review, and one after a
// clean review refuses `close --finished`, each with `TreeChanged` and
// `Drift`, the `Drift` naming the current tree (the correction's or the
// implementation's kept end), the worktree's snapshot and the one path,
// launching, appending, keeping and writing a ref for nothing. The
// re-review follows a review of the correction whose finding the owner
// overruled (F1 of review mxbokj7h-fa2gsv).
import { describe, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { type Role, Roles } from "../../src/domain/roles.ts"
import { attestedClose, attestedReview } from "./handoff-commands.ts"
import * as twoFindings from "../fixtures/clients/codex-review-two-findings.ts"
import {
  afterClean,
  afterFindings,
  corrected,
  reviewed,
} from "./handoff-steps.ts"
import { keptOf, launchedAt } from "./back-up-repository-fixtures.ts"
import { driftRefuses, handEdit } from "./drift-refusals.ts"
import { overruled } from "./rulings-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** The kept end of the first attempt in `role`. */
const keptEndOf = (harness: Harness, role: Role) =>
  Effect.flatMap(launchedAt(harness, role, 0), (attempt) =>
    keptOf(harness, "end", Option.some(attempt.opId)),
  )

// F1 of review mxbokj7h-fa2gsv: after a usable correction `review` is a
// first review of the correction, where only `Drift` applies. A re-review,
// on the reviewed tree, needs the awaited review's finding overruled; the
// current tree is still the correction's kept end, which the review never
// moves.
const reReviewDrifts = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* corrected(harness)
    const end = yield* keptEndOf(harness, Roles.Corrector)
    yield* reviewed(harness, twoFindings.codexReviewTwoFindings)
    yield* overruled(harness, "F1", "The period is optional.")
    handEdit(harness)
    yield* driftRefuses(
      harness,
      attestedReview(harness),
      ["TreeChanged", "Drift"],
      end.tree,
    )
  })

const closeDrifts = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterClean(harness)
    const end = yield* keptEndOf(harness, Roles.Implementer)
    handEdit(harness)
    yield* driftRefuses(
      harness,
      attestedClose(harness),
      ["TreeChanged", "Drift"],
      end.tree,
    )
  })

describe("drift on re-review and close through Program", () => {
  it.effect(
    "a hand edit after an overrule on the correction's review refuses " +
      "the re-review with TreeChanged and Drift",
    () => withHarness({ repository: true }, reReviewDrifts),
    repositoryHarnessMillis,
  )
  it.effect(
    "a hand edit after a clean review refuses close --finished with " +
      "TreeChanged and Drift",
    () => withHarness({ repository: true }, closeDrifts),
    repositoryHarnessMillis,
  )
})
