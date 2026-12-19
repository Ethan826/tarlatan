// `task status` judges a review usable by the one Features predicate that
// `session open` and `--settles` use (dogfood-18 owner rulings 4 and 13):
// `Success`, or `ChangesRequested` with decoded findings, and nothing else.
// A `ChangesRequested` record with no decoded findings is shown as not
// usable, which the outcome-only rule of dogfood-17 would have called
// usable (finding F3 of review mx91aujk-ihnyle).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { ChangesRequested, Success } from "../../src/domain/outcomes.ts"
import { TaskReviewDone } from "../../src/domain/task-status.ts"
import { renderTaskStatus } from "../../src/format/task-status.ts"
import { taskStatusOf } from "../../src/program/task-status.ts"
import { intent, record } from "../features/task-ruling-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { append } from "./session-steps.ts"
import { statusContext } from "./task-review-fixtures.ts"
import { digestNow, resolved } from "./task-ruling-fixtures.ts"

/**
 * Three complete reviews of the task at its current digest: op-1 asking
 * for changes with no decoded findings, op-2 asking for changes with one
 * finding, and op-3 clean.
 */
const seeded = (harness: Harness) => {
  const spec = (op: string) => ({
    op,
    path: resolved(harness.taskFile),
    digest: digestNow(harness.taskFile),
  })
  return append(harness, [
    intent(spec("op-1")),
    record("op-1", new ChangesRequested(), Option.none()),
    intent(spec("op-2")),
    record("op-2", new ChangesRequested(), Option.some(["F1"])),
    intent(spec("op-3")),
    record("op-3", new Success(), Option.some([])),
  ])
}

const changesWithoutFindings = (harness: Harness) =>
  Effect.gen(function* () {
    yield* seeded(harness)
    const report = yield* taskStatusOf(statusContext(harness), harness.taskFile)
    const reviews = Arr.flatMap(report.digests, (digest) => digest.reviews)
    const done = Arr.filter(reviews, Schema.is(TaskReviewDone))
    expect(Arr.length(done)).toBe(Arr.length(reviews))
    expect(Arr.map(done, (review) => [review.opId, review.usable])).toEqual([
      ["op-1", false],
      ["op-2", true],
      ["op-3", true],
    ])
    const text = renderTaskStatus(report)
    expect(text).toContain(
      "review op-1 codex ChangesRequested not usable findings none",
    )
    expect(text).toContain(
      "review op-2 codex ChangesRequested usable findings 1",
    )
    expect(text).toContain("review op-3 codex Success usable findings 0")
  })

describe("task status's usable reviews", () => {
  it.effect(
    "shows a ChangesRequested record with no decoded findings as not " +
      "usable, one with findings as usable",
    () => withHarness({}, changesWithoutFindings),
  )
})
