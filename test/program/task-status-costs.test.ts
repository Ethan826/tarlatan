// `task status` shows each review's cost (dogfood-20 owner ruling 7; finding
// F7): two reviews of one task recorded with different costs, each with its
// own; one recorded before this release, with no `StepCostRecorded`, and one
// incomplete, each `CostUnrecorded`; in `--json`'s report and in the text,
// where each review's cost line follows its rollout line, or its first line
// for an incomplete review (finding F1 of review mxapq7tl-1e2s79); and in the
// JSON `--json` prints, each op id's encoded cost (finding F1 of review
// mxare61f-5ot2eo).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Predicate, Schema, String } from "effect"
import { TextEncoder } from "node:util"
import {
  type ProjectLog,
  ProjectLogError,
  TaskReviewRecorded,
} from "../../src/domain/events.ts"
import { StepCostRecorded } from "../../src/domain/step-cost.ts"
import { CostUnrecorded } from "../../src/domain/step-cost-totals.ts"
import { verifiedReviewProfile } from "../../src/domain/profiles.ts"
import { TaskReviewDone } from "../../src/domain/task-status.ts"
import {
  renderTaskStatus,
  TaskStatusJson,
} from "../../src/format/task-status.ts"
import { taskReview } from "../../src/program/task-review.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { codexCostOf, costFixture } from "../features/step-cost-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { reviewContext, reviewedTask } from "./task-review-fixtures.ts"
import { reviewsOf, statusOf } from "./task-status-fixtures.ts"

/** A Codex stream of one turn whose usage is `input_tokens` 7 alone. */
const sevenTokens = new TextEncoder().encode(
  '{"type":"turn.completed","usage":{"input_tokens":7}}\n',
)

/** Publishes `bytes` in place of every published raw file. */
const publishRaw = (harness: Harness, bytes: Uint8Array) => {
  harness.inject.publishedBytes = Option.some((path) =>
    String.endsWith(".raw.jsonl")(path) ? Option.some(bytes) : Option.none(),
  )
}

/** The log with every `StepCostRecorded` dropped, as a release before. */
const withoutCostRecords = (log: ProjectLog): ProjectLog => ({
  readFrom: log.readFrom,
  append: (expected, events) =>
    log.append(
      expected,
      Arr.filter(events, Predicate.not(Schema.is(StepCostRecorded))),
    ),
})

/** A task review recorded as a release before this one records it. */
const reviewedBeforeThisRelease = (harness: Harness) =>
  Effect.suspend(() => {
    harness.client.enqueue(codexReviewClean)
    const context = reviewContext(harness)
    const log = withoutCostRecords(context.capabilities.log)
    return taskReview(
      { ...context, capabilities: { ...context.capabilities, log } },
      { taskFile: harness.taskFile, includes: [] },
    )
  })

/** Fails the append that holds a task review's record, once. */
const recordFails = (harness: Harness) => {
  harness.inject.appendFails = Option.some((events) =>
    events.some(Schema.is(TaskReviewRecorded))
      ? Option.some(new ProjectLogError({ reason: "injected" }))
      : Option.none(),
  )
}

/** A recorded review's cost line follows its outcome and rollout lines. */
const doneOffset = 2

/** An incomplete review's cost line follows its first line. */
const incompleteOffset = 1

/**
 * The line `offset` lines after review `opId`'s first line in the text of
 * `task status`, or `missing` when there is none.
 */
const costLineOf = (
  lines: ReadonlyArray<string>,
  opId: string,
  offset: number,
) =>
  Option.getOrElse(
    Option.flatMap(
      Arr.findFirstIndex(lines, String.startsWith(`  review ${opId} `)),
      (index) => Arr.get(lines, index + offset),
    ),
    () => "missing",
  )

/**
 * The reviews of a parsed `--json` report, each narrowed to its op id and its
 * cost as encoded.
 */
const ReviewCostFields = Schema.Struct({
  digests: Schema.Array(
    Schema.Struct({
      reviews: Schema.Array(
        Schema.Struct({ opId: Schema.String, cost: Schema.Unknown }),
      ),
    }),
  ),
})

/**
 * Each review's op id and cost as `task status --json` prints them: the
 * report encoded through `TaskStatusJson`, laid out as JSON text and parsed
 * back (finding F1 of review mxare61f-5ot2eo).
 */
const jsonCostsOf = (report: typeof TaskStatusJson.Type) =>
  Effect.gen(function* () {
    const encoded = yield* Schema.encodeUnknownEffect(TaskStatusJson)(report)
    const parsed: unknown = JSON.parse(JSON.stringify(encoded))
    const fields = yield* Schema.decodeUnknownEffect(ReviewCostFields)(parsed)
    return Arr.flatMap(fields.digests, (digest) =>
      Arr.map(digest.reviews, (review) => [review.opId, review.cost] as const),
    )
  })

/** The encoded cost of a review recorded with no `StepCostRecorded`. */
const unrecordedJson = { _tag: "CostUnrecorded" }

/** The encoded cost of a review that reported `tokens` in one turn. */
const oneTurnJson = (tokens: Readonly<Record<string, number>>) => ({
  _tag: "CodexCost",
  turns: 1,
  model: verifiedReviewProfile.model,
  tokens,
})

const eachReviewItsCost = (harness: Harness) =>
  Effect.gen(function* () {
    const old = yield* reviewedBeforeThisRelease(harness)
    const oneTurn = costFixture("codex-one-turn.jsonl")
    publishRaw(harness, oneTurn)
    const first = yield* reviewedTask(harness, codexReviewClean)
    publishRaw(harness, sevenTokens)
    const second = yield* reviewedTask(harness, codexReviewClean)
    recordFails(harness)
    yield* Effect.exit(reviewedTask(harness, codexReviewClean))
    const report = yield* statusOf(harness)
    const reviews = reviewsOf(report)
    const incomplete = yield* Effect.fromOption(Arr.get(reviews, 3))
    expect(Arr.map(reviews, Schema.is(TaskReviewDone))).toEqual([
      true,
      true,
      true,
      false,
    ])
    expect(Arr.map(reviews, (review) => review.opId).slice(0, 3)).toEqual([
      old.opId,
      first.opId,
      second.opId,
    ])
    expect(Arr.map(reviews, (review) => review.cost)).toEqual([
      new CostUnrecorded(),
      codexCostOf(oneTurn),
      codexCostOf(sevenTokens),
      new CostUnrecorded(),
    ])
    expect(codexCostOf(oneTurn)).not.toEqual(codexCostOf(sevenTokens))
    expect(yield* jsonCostsOf(report)).toEqual([
      [old.opId, unrecordedJson],
      [
        first.opId,
        oneTurnJson({
          input_tokens: 1114690,
          cached_input_tokens: 1020160,
          cache_write_input_tokens: 0,
          output_tokens: 8084,
          reasoning_output_tokens: 720,
        }),
      ],
      [second.opId, oneTurnJson({ input_tokens: 7 })],
      [incomplete.opId, unrecordedJson],
    ])
    const lines = String.split(renderTaskStatus(report), "\n")
    const model = verifiedReviewProfile.model
    expect(costLineOf(lines, old.opId, doneOffset)).toBe("    cost: unrecorded")
    expect(costLineOf(lines, first.opId, doneOffset)).toBe(
      `    cost: codex model ${model} turns 1 tokens input_tokens 1114690, ` +
        "cached_input_tokens 1020160, cache_write_input_tokens 0, " +
        "output_tokens 8084, reasoning_output_tokens 720",
    )
    expect(costLineOf(lines, second.opId, doneOffset)).toBe(
      `    cost: codex model ${model} turns 1 tokens input_tokens 7`,
    )
    expect(costLineOf(lines, incomplete.opId, incompleteOffset)).toBe(
      "    cost: unrecorded",
    )
  })

describe("task status shows each review's cost (dogfood-20)", () => {
  it.effect("its own, or unrecorded for an old or incomplete one", () =>
    withHarness({}, eachReviewItsCost),
  )
})
