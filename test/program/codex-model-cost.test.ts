// Dogfood-31 ruling 7: `CodexCost.model` carries the model passed to
// `-m`, not the review profile's constant. A clean Codex run with
// `gpt-6-sol` configured (the pair accepted) records `gpt-6-sol`, through
// a session step (`review`) and through a task review; with the default
// model each records `gpt-6.2-sol` as before. Counterexamples: the writer
// left on the profile's constant; one recording path only.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { CodexCost, StepCostRecorded } from "../../src/domain/step-cost.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { checkPassed, withChecks } from "./check-gate-steps.ts"
import { offeredModel, pairAccepted } from "./codex-model-harness.ts"
import { afterImplement, eventsWhere, reviewed } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened } from "./session-steps.ts"
import { reviewedTask } from "./task-review-fixtures.ts"

/** The model both profiles were verified with. */
const verifiedModel = "gpt-6.2-sol"

/** The model of the last Codex cost recorded in `harness`'s log. */
const lastCodexModel = (harness: Harness) =>
  Effect.map(eventsWhere(harness, Schema.is(StepCostRecorded)), (records) =>
    Option.map(
      Arr.findLast(records, (record) => Schema.is(CodexCost)(record.reported)),
      (record) =>
        Schema.is(CodexCost)(record.reported) ? record.reported.model : "",
    ),
  )

/** A Codex review owed on a checked tree. */
const reviewOwed = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    yield* checkPassed(harness)
    return harness
  })

/** A session review run over `variant` of the harness. */
const sessionReviewCost =
  (variant: (harness: Harness) => Harness, expected: string) =>
  (base: Harness) =>
    Effect.gen(function* () {
      const harness = yield* reviewOwed(base)
      const recorded = yield* reviewed(variant(harness))
      expect(Schema.is(CodexCost)(recorded.cost)).toBe(true)
      expect(yield* lastCodexModel(harness)).toEqual(Option.some(expected))
    })

/** A task review run over `variant` of the harness. */
const taskReviewCost =
  (variant: (harness: Harness) => Harness, expected: string) =>
  (harness: Harness) =>
    Effect.gen(function* () {
      yield* opened(harness)
      yield* reviewedTask(variant(harness), codexReviewClean)
      expect(yield* lastCodexModel(harness)).toEqual(Option.some(expected))
    })

/** The harness as it is: the default model. */
const asConfigured = (harness: Harness) => harness

describe("the cost record carries the model passed to -m (ruling 7)", () => {
  it.effect(
    "a session review records gpt-6-sol when configured",
    () =>
      withHarness(
        { repository: true },
        sessionReviewCost(pairAccepted, offeredModel),
      ),
    repositoryHarnessMillis,
  )
  it.effect(
    "a session review records the verified model by default",
    () =>
      withHarness(
        { repository: true },
        sessionReviewCost(asConfigured, verifiedModel),
      ),
    repositoryHarnessMillis,
  )
  it.effect("a task review records gpt-6-sol when configured", () =>
    withHarness({}, taskReviewCost(pairAccepted, offeredModel)),
  )
  it.effect("a task review records the verified model by default", () =>
    withHarness({}, taskReviewCost(asConfigured, verifiedModel)),
  )
})
