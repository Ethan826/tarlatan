// Where a cost is recorded (dogfood-20 owner rulings 4 and 5): a step's
// `StepCostRecorded` is in batch F's one append, right after
// `ReportRecorded` and before the plan's extras, with the attempt's own op id
// and client; a task review's is in the one append of its
// `TaskReviewRecorded`, right after it; and each launch's returned
// `AttemptRecorded.cost` is its own record's. Counted at the injected log's
// `append` (the trace), not by reading the log back. What the CLI prints is
// checked through `main` in launch-output-costs.test.ts (finding F9 of
// review mxapq7tl-1e2s79).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Predicate, Schema, String } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { StepCostRecorded } from "../../src/domain/step-cost.ts"
import * as findings from "../fixtures/clients/codex-review-findings.ts"
import {
  claudeCostOf,
  codexCostOf,
  costFixture,
} from "../features/step-cost-fixtures.ts"
import { afterImplement, eventsWhere, reviewed } from "./handoff-steps.ts"
import { logBatch, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { reviewedTask } from "./task-review-fixtures.ts"

/** The log appends the harness traced that hold an event tagged `tag`. */
const appendsHolding = (harness: Harness, tag: string) =>
  Arr.filter(
    harness.trace,
    (entry) =>
      entry.kind === "log" && entry.items.some(Predicate.isTagged(tag)),
  )

/** Publishes `bytes` in place of every published raw file. */
const publishRaw = (harness: Harness, bytes: Uint8Array) => {
  harness.inject.publishedBytes = Option.some((path) =>
    String.endsWith(".raw.jsonl")(path) ? Option.some(bytes) : Option.none(),
  )
}

const batchFWithExtra = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    harness.trace.length = 0
    const recorded = yield* reviewed(harness, findings.codexReviewFindings)
    const closing = appendsHolding(harness, "Finished")
    expect(closing).toHaveLength(1)
    expect(closing[0]).toMatchObject(
      logBatch(
        "Finished",
        "ReportRecorded",
        "StepCostRecorded",
        "FindingsRecorded",
        "ReviewRolloutRecorded",
        "SnapshotKept",
      ),
    )
    expect(closing[0]?.items[2]).toMatchObject({
      opId: recorded.opId,
      client: Clients.Codex,
    })
  })

const taskReviewAppend = (harness: Harness) =>
  Effect.gen(function* () {
    const recorded = yield* reviewedTask(harness, findings.codexReviewFindings)
    const closing = appendsHolding(harness, "TaskReviewRecorded")
    expect(closing).toHaveLength(1)
    expect(closing[0]).toMatchObject(
      logBatch("TaskReviewRecorded", "StepCostRecorded"),
    )
    expect(closing[0]?.items[1]).toMatchObject({
      opId: recorded.opId,
      client: Clients.Codex,
    })
  })

const eachLaunchItsOwnCost = (harness: Harness) =>
  Effect.gen(function* () {
    const claudeBytes = costFixture("claude-two-models.jsonl")
    const codexBytes = costFixture("codex-one-turn.jsonl")
    publishRaw(harness, claudeBytes)
    const implement = yield* afterImplement(harness)
    publishRaw(harness, codexBytes)
    const review = yield* reviewed(harness, findings.codexReviewFindings)
    const records = yield* eventsWhere(harness, Schema.is(StepCostRecorded))
    const recordOf = (opId: string) =>
      Option.map(
        Arr.findFirst(records, (record) => record.opId === opId),
        (record) => record.reported,
      )
    expect(implement.cost).toEqual(claudeCostOf(claudeBytes))
    expect(review.cost).toEqual(codexCostOf(codexBytes))
    expect(Option.some(implement.cost)).toEqual(recordOf(implement.opId))
    expect(Option.some(review.cost)).toEqual(recordOf(review.opId))
    expect(implement.cost).not.toEqual(review.cost)
  })

describe("where a step's cost is recorded (dogfood-20)", () => {
  it.effect(
    "in batch F's one append, after ReportRecorded and before the extras",
    () => withHarness({ repository: true }, batchFWithExtra),
    repositoryHarnessMillis,
  )
  it.effect("in the task review's one append, after its record", () =>
    withHarness({}, taskReviewAppend),
  )
  it.effect(
    "printed by each launch as its own record's cost",
    () => withHarness({ repository: true }, eachLaunchItsOwnCost),
    repositoryHarnessMillis,
  )
})
