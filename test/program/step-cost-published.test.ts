// The cost is the published raw file's (dogfood-20 owner rulings 3 and 4;
// finding F6): when the published bytes differ from the lines the client
// printed, the record is the published bytes' cost, on a step and on a task
// review; a failed read of the published `.raw.jsonl` after its publication
// records `CostRawUnreadable` and changes neither the outcome nor the other
// events, which equal a control run's whose read succeeds (finding F4 of
// review mxaqjb88-1zh5br). A review cut off by its usage limit is in
// step-cost-usage-limit.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema, String } from "effect"
import { TextEncoder } from "node:util"
import { Clients } from "../../src/domain/clients.ts"
import { ChangesRequested, Success } from "../../src/domain/outcomes.ts"
import {
  CostRawUnreadable,
  StepCostRecorded,
} from "../../src/domain/step-cost.ts"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import * as findings from "../fixtures/clients/codex-review-findings.ts"
import {
  claudeCostOf,
  codexCostOf,
  costFixture,
} from "../features/step-cost-fixtures.ts"
import { eventsWhere, implemented } from "./handoff-steps.ts"
import { logBatch, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"
import { reviewedTask } from "./task-review-fixtures.ts"

/** Whether a path is a published raw file, not its `.streaming` file. */
const isPublishedRaw = String.endsWith(".raw.jsonl")

/** Publishes `bytes` in place of every published raw file. */
const publishRaw = (harness: Harness, bytes: Uint8Array) => {
  harness.inject.publishedBytes = Option.some((path) =>
    isPublishedRaw(path) ? Option.some(bytes) : Option.none(),
  )
}

/** The one cost record in the log. */
const onlyCost = (harness: Harness) =>
  Effect.gen(function* () {
    const records = yield* eventsWhere(harness, Schema.is(StepCostRecorded))
    expect(records).toHaveLength(1)
    return yield* Effect.fromOption(Arr.head(records))
  })

/** The last log append the harness traced. */
const lastAppend = (harness: Harness) =>
  Arr.findLast(harness.trace, (entry) => entry.kind === "log")

const stepPublishedNotShown = (harness: Harness) =>
  Effect.gen(function* () {
    const published = costFixture("claude-two-models.jsonl")
    yield* opened(harness)
    publishRaw(harness, published)
    const recorded = yield* implemented(harness, claudeSuccess)
    const cost = yield* onlyCost(harness)
    expect(cost.reported).toEqual(claudeCostOf(published))
    expect(cost.reported).not.toEqual(
      claudeCostOf(bytesOfLines(claudeSuccess.lines)),
    )
    expect(recorded.cost).toEqual(cost.reported)
  })

const taskReviewPublishedNotShown = (harness: Harness) =>
  Effect.gen(function* () {
    const published = costFixture("codex-one-turn.jsonl")
    publishRaw(harness, published)
    yield* reviewedTask(harness, findings.codexReviewFindings)
    const cost = yield* onlyCost(harness)
    expect(cost.reported).toEqual(codexCostOf(published))
    expect(cost.reported).not.toEqual(
      codexCostOf(bytesOfLines(findings.codexReviewFindings.lines)),
    )
  })

/** `value` as JSON, with the harness's directory written `<dir>`. */
const normalized = (harness: Harness, value: unknown): string =>
  String.replaceAll(harness.dir, "<dir>")(JSON.stringify(value))

/**
 * The last log append's events other than the cost, as JSON with the
 * harness's directory written `<dir>`, so two harnesses' appends compare.
 */
const endWithoutCost = (harness: Harness): string =>
  normalized(
    harness,
    Arr.filter(
      Option.match(lastAppend(harness), {
        onNone: () => [],
        onSome: (entry) => entry.items,
      }),
      (item) => !Schema.is(StepCostRecorded)(item),
    ),
  )

/**
 * Runs `implement` with `claudeSuccess`, the published raw's read failing
 * when `readFails` is set; returns the printed record and the end batch
 * without its cost.
 */
const stepEnd = (readFails: boolean) => (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    if (readFails) harness.inject.readFails = Option.some(isPublishedRaw)
    const recorded = yield* implemented(harness, claudeSuccess)
    return {
      recorded: normalized(harness, {
        opId: recorded.opId,
        grantId: recorded.grantId,
        outcome: recorded.outcome,
        rawPath: recorded.rawPath,
        handoffPath: recorded.handoffPath,
      }),
      outcome: recorded.outcome,
      cost: recorded.cost,
      end: endWithoutCost(harness),
    }
  })

// The other events are those of a control run of the same fixture whose
// read succeeds (finding F4 of review mxaqjb88-1zh5br): a read failure that
// changed a digest, the findings or the rollout fails here.
const stepRawUnreadable = (harness: Harness) =>
  Effect.gen(function* () {
    const control = yield* withHarness({}, stepEnd(false))
    const unread = yield* stepEnd(true)(harness)
    expect(unread.outcome).toEqual(new Success())
    const unreadable = new CostRawUnreadable({ reason: "injected" })
    expect(unread.cost).toEqual(unreadable)
    expect((yield* onlyCost(harness)).reported).toEqual(unreadable)
    expect(Option.getOrUndefined(lastAppend(harness))).toMatchObject(
      logBatch(
        "Finished",
        "ReportRecorded",
        "StepCostRecorded",
        "SnapshotKept",
      ),
    )
    expect(unread.end).toBe(control.end)
    expect(unread.recorded).toBe(control.recorded)
  })

/**
 * Runs `task review` with the findings fixture, the published raw's read
 * failing when `readFails` is set; returns the printed record and the
 * record's append without its cost.
 */
const taskReviewEnd = (readFails: boolean) => (harness: Harness) =>
  Effect.gen(function* () {
    if (readFails) harness.inject.readFails = Option.some(isPublishedRaw)
    const recorded = yield* reviewedTask(harness, findings.codexReviewFindings)
    return {
      recorded,
      printed: normalized(harness, recorded),
      end: endWithoutCost(harness),
    }
  })

const taskReviewRawUnreadable = (harness: Harness) =>
  Effect.gen(function* () {
    const control = yield* withHarness({}, taskReviewEnd(false))
    const unread = yield* taskReviewEnd(true)(harness)
    expect(unread.recorded.outcome).toEqual(new ChangesRequested())
    expect(Option.isSome(unread.recorded.findings)).toBe(true)
    const cost = yield* onlyCost(harness)
    expect(cost).toEqual(
      new StepCostRecorded({
        opId: unread.recorded.opId,
        client: Clients.Codex,
        reported: new CostRawUnreadable({ reason: "injected" }),
      }),
    )
    expect(Option.getOrUndefined(lastAppend(harness))).toMatchObject(
      logBatch("TaskReviewRecorded", "StepCostRecorded"),
    )
    expect(unread.end).toBe(control.end)
    expect(unread.printed).toBe(control.printed)
  })

/** Lines as a stream's bytes, each ended with a newline. */
const bytesOfLines = (lines: ReadonlyArray<string>) =>
  new TextEncoder().encode(lines.map((line) => `${line}\n`).join(""))

describe("the cost is the published raw file's (dogfood-20)", () => {
  it.effect("a step's, when it differs from the lines shown", () =>
    withHarness({}, stepPublishedNotShown),
  )
  it.effect("a task review's, when it differs from the lines shown", () =>
    withHarness({}, taskReviewPublishedNotShown),
  )
  it.effect("a step whose published raw cannot be read is unchanged", () =>
    withHarness({}, stepRawUnreadable),
  )
  it.effect(
    "a task review whose published raw cannot be read is unchanged",
    () => withHarness({}, taskReviewRawUnreadable),
  )
})
