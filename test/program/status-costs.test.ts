// `status` shows the open session's costs (dogfood-20 owner ruling 6)
// through the Program: an implement's recorded cost under its op id and
// role, an attempt whose batch F never landed as `CostUnrecorded`, and the
// zero value of `costs` with no session open. The totals' arithmetic is in
// test/features/step-cost-totals.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema, String } from "effect"
import { Finished, ProjectLogError } from "../../src/domain/events.ts"
import { Roles } from "../../src/domain/roles.ts"
import { CostUnrecorded } from "../../src/domain/step-cost-totals.ts"
import { noSessionCosts } from "../../src/features/step-cost-totals.ts"
import { implement } from "../../src/program/implement.ts"
import { status } from "../../src/program/status.ts"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import { claudeCostOf, costFixture } from "../features/step-cost-fixtures.ts"
import { implemented } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"

const implementShown = (harness: Harness) =>
  Effect.gen(function* () {
    const published = costFixture("claude-two-models.jsonl")
    yield* opened(harness)
    harness.inject.publishedBytes = Option.some((path) =>
      String.endsWith(".raw.jsonl")(path)
        ? Option.some(published)
        : Option.none(),
    )
    const recorded = yield* implemented(harness, claudeSuccess)
    const report = yield* status(harness.status)
    expect(report.costs.attempts).toEqual([
      {
        opId: recorded.opId,
        role: Roles.Implementer,
        cost: claudeCostOf(published),
      },
    ])
    expect(report.costs.totals.claude).toMatchObject({
      attempts: 1,
      reported: 1,
      dollars: { sum: 2.6301579999999993, from: 1 },
    })
  })

const interruptedUnrecorded = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    harness.inject.appendFails = Option.some((events) =>
      events.some(Schema.is(Finished))
        ? Option.some(new ProjectLogError({ reason: "injected" }))
        : Option.none(),
    )
    yield* Effect.exit(implement(harness.context, { waive: false }))
    const report = yield* status(harness.status)
    expect(report.costs.attempts).toMatchObject([
      { role: Roles.Implementer, cost: new CostUnrecorded() },
    ])
    expect(report.costs.totals.claude).toMatchObject({
      attempts: 1,
      reported: 0,
      unreported: 0,
      unrecorded: 1,
    })
  })

const noSessionZero = (harness: Harness) =>
  Effect.gen(function* () {
    expect((yield* status(harness.status)).costs).toEqual(noSessionCosts)
  })

describe("status shows the open session's costs (dogfood-20)", () => {
  it.effect("an implement's recorded cost", () =>
    withHarness({}, implementShown),
  )
  it.effect("an attempt with no cost record as CostUnrecorded", () =>
    withHarness({}, interruptedUnrecorded),
  )
  it.effect("the zero value with no session open", () =>
    withHarness({}, noSessionZero),
  )
})
