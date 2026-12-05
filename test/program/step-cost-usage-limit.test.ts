// A Codex review cut off by its usage limit (dogfood-20, the plan's Review
// Focus; finding F6) keeps the outcome it gets today, `Unclassified`,
// written out here rather than computed by the classifier production uses
// (finding F10 of review mxapq7tl-1e2s79), and records `NoCostReported`:
// as a task review, and as a session review, whose batch F holds the
// `Unclassified` `Finished` and, right after `ReportRecorded`, the review's
// own `NoCostReported` (finding F3 of review mxaqjb88-1zh5br). Split from
// step-cost-published.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema, String } from "effect"
import { readFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { Unclassified } from "../../src/domain/outcomes.ts"
import { NoCostReported, StepCostRecorded } from "../../src/domain/step-cost.ts"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import {
  type ClientScript,
  exitedWith,
} from "../fixtures/clients/fake-client.ts"
import { eventsWhere, implemented, reviewed } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened } from "./session-steps.ts"
import { reviewedTask } from "./task-review-fixtures.ts"

/** The lines of the Codex run cut off by its usage limit, as printed. */
const usageLimitLines = (): ReadonlyArray<string> =>
  Arr.filter(
    String.split(
      readFileSync("test/fixtures/cost/codex-usage-limit.jsonl", "utf8"),
      "\n",
    ),
    String.isNonEmpty,
  )

/** Codex printing the usage-limit fixture's lines, then exiting with 1. */
const usageLimitScript = (): ClientScript => ({
  lines: usageLimitLines(),
  exit: exitedWith(1),
})

const taskReviewUsageLimit = (harness: Harness) =>
  Effect.gen(function* () {
    const recorded = yield* reviewedTask(harness, usageLimitScript())
    expect(recorded.outcome).toEqual(new Unclassified())
    const records = yield* eventsWhere(harness, Schema.is(StepCostRecorded))
    expect(records).toEqual([
      new StepCostRecorded({
        opId: recorded.opId,
        client: Clients.Codex,
        reported: new NoCostReported(),
      }),
    ])
  })

const sessionReviewUsageLimit = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implemented(harness, claudeSuccess)
    harness.trace.length = 0
    const recorded = yield* reviewed(harness, usageLimitScript())
    expect(recorded.outcome).toEqual(new Unclassified())
    expect(recorded.cost).toEqual(new NoCostReported())
    const end = Arr.findLast(harness.trace, (entry) => entry.kind === "log")
    expect(Option.map(end, (entry) => entry.items.slice(0, 3))).toEqual(
      Option.some([
        expect.objectContaining({
          _tag: "Finished",
          opId: recorded.opId,
          outcome: new Unclassified(),
        }),
        expect.objectContaining({
          _tag: "ReportRecorded",
          opId: recorded.opId,
        }),
        new StepCostRecorded({
          opId: recorded.opId,
          client: Clients.Codex,
          reported: new NoCostReported(),
        }),
      ]),
    )
  })

describe("a Codex review cut off by its usage limit (dogfood-20)", () => {
  it.effect("as a task review: Unclassified, no cost reported", () =>
    withHarness({}, taskReviewUsageLimit),
  )
  it.effect(
    "as a session review: Unclassified, no cost reported, in batch F",
    () => withHarness({ repository: true }, sessionReviewUsageLimit),
    repositoryHarnessMillis,
  )
})
