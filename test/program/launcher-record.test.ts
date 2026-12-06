// The launcher record (dogfood-21 owner rulings 3 and 4): batch I's single
// append holds `Intended` then `LauncherRecorded` with the attempt's op id,
// the injected pid and the start of exactly one UTC listing taken before
// that append; a task review's intent append holds `TaskReviewIntended`
// then `LauncherRecorded`, and its launch append follows. A listing that
// fails to read, does not decode, lacks the pid or lists a start that does
// not decode records the event without `startedAt`, and the launch runs
// on. A launch refused before its intent takes no listing and appends
// nothing.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import {
  Finished,
  Intended,
  TaskReviewIntended,
  TaskReviewLaunched,
} from "../../src/domain/events.ts"
import { LauncherRecorded, UtcZone } from "../../src/domain/launcher.ts"
import { ProcessReadFailed } from "../../src/domain/process.ts"
import { taskReview } from "../../src/program/task-review.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import {
  type Answer,
  appendIndex,
  header,
  implementWith,
  inUtc,
  itemsAt,
  type ListingCall,
  listed,
  recording,
  rowOf,
} from "./launcher-record-fixtures.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { launcherPid } from "./session-harness-constants.ts"
import { type Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"
import { reviewContext } from "./task-review-fixtures.ts"

/** The start a launcher record is expected to hold. */
type Expected = Option.Option<number>

/**
 * Runs `implement` over a listing answering `answer`; asserts batch I holds
 * `Intended` then the launcher record whose start is `start`, after one
 * UTC listing taken before it; and that the attempt finished.
 */
const recordedWith = (answer: Answer, start: Expected) => (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const calls: Array<ListingCall> = []
    const readProcesses = recording(harness, calls, answer)
    const result = yield* implementWith(harness, readProcesses)
    const index = appendIndex(harness, Schema.is(Intended))
    const batch = itemsAt(harness, index)
    const intentAt = batch.findIndex(Schema.is(Intended))
    expect(batch[intentAt + 1]).toEqual(
      new LauncherRecorded({
        opId: result.opId,
        pid: launcherPid,
        startedAt: start,
      }),
    )
    expect(batch.filter(Schema.is(LauncherRecorded))).toHaveLength(1)
    expect(calls.map(inUtc)).toEqual([true])
    expect(calls[0]?.traceLength).toBeLessThanOrEqual(index)
    const events = yield* eventsOf(harness)
    expect(events.some(Schema.is(Finished))).toBe(true)
  })

/** The listing of the launcher with a start that is no calendar time. */
const impossibleStart = header + rowOf(launcherPid, "Mon Nov 31 10:00:00 2026")

/** The listing of another process only. */
const otherProcess = header + rowOf(7, "Thu Dec  3 09:15:02 2026")

describe("batch I's launcher record", () => {
  it.effect("holds the pid and the start of the one UTC listing", () =>
    withHarness(
      {},
      recordedWith(Effect.succeed(listed), Option.some(1_796_289_302)),
    ),
  )
  it.effect("has no start when the listing fails to read", () =>
    withHarness(
      {},
      recordedWith(
        Effect.fail(new ProcessReadFailed({ reason: "ps broke" })),
        Option.none(),
      ),
    ),
  )
  it.effect("has no start when the listing does not decode", () =>
    withHarness(
      {},
      recordedWith(Effect.succeed(`${header}not a row\n`), Option.none()),
    ),
  )
  it.effect("has no start when the listing lacks the pid", () =>
    withHarness({}, recordedWith(Effect.succeed(otherProcess), Option.none())),
  )
  it.effect("has no start when the pid's start does not decode", () =>
    withHarness(
      {},
      recordedWith(Effect.succeed(impossibleStart), Option.none()),
    ),
  )
})

/** No session open: `implement` is refused before its intent. */
const refusedBeforeIntent = (harness: Harness) =>
  Effect.gen(function* () {
    const before = yield* eventsOf(harness)
    harness.trace.length = 0
    const calls: Array<ListingCall> = []
    const readProcesses = recording(harness, calls, Effect.succeed(listed))
    const exit = yield* Effect.exit(implementWith(harness, readProcesses))
    expect(Exit.isFailure(exit)).toBe(true)
    expect(calls).toEqual([])
    expect(harness.trace.filter((entry) => entry.kind === "log")).toEqual([])
    expect(yield* eventsOf(harness)).toEqual(before)
  })

/**
 * A task review: its intent append holds `TaskReviewIntended` then the
 * launcher record, after one UTC listing; its launch append comes later.
 */
const reviewRecorded = (harness: Harness) =>
  Effect.gen(function* () {
    const calls: Array<ListingCall> = []
    const readProcesses = recording(harness, calls, Effect.succeed(listed))
    const context = reviewContext(harness)
    harness.client.enqueue(codexReviewClean)
    const recorded = yield* taskReview(
      {
        ...context,
        capabilities: { ...context.capabilities, readProcesses },
      },
      { taskFile: harness.taskFile, includes: [] },
    )
    const intentIndex = appendIndex(harness, Schema.is(TaskReviewIntended))
    expect(itemsAt(harness, intentIndex)).toEqual([
      expect.objectContaining({ _tag: "TaskReviewIntended" }),
      new LauncherRecorded({
        opId: recorded.opId,
        pid: launcherPid,
        startedAt: Option.some(1_796_289_302),
      }),
    ])
    const launchIndex = appendIndex(harness, Schema.is(TaskReviewLaunched))
    expect(launchIndex).toBeGreaterThan(intentIndex)
    expect(calls.map(inUtc)).toEqual([true])
    expect(calls[0]?.traceLength).toBeLessThanOrEqual(intentIndex)
    expect(Arr.length(itemsAt(harness, launchIndex))).toBe(1)
  })

/**
 * The control for counting runs (dogfood-22 ruling 13): a listing Effect
 * built once and run twice records two calls, so the exact-one-listing
 * assertion `[true]` fails on it, where counting constructions would see
 * one call and pass.
 */
const builtOnceRunTwice = (harness: Harness) =>
  Effect.gen(function* () {
    const calls: Array<ListingCall> = []
    const readProcesses = recording(harness, calls, Effect.succeed(listed))
    const listing = readProcesses(new UtcZone())
    yield* listing
    yield* listing
    expect(calls.map(inUtc)).toEqual([true, true])
    expect(calls.map(inUtc)).not.toEqual([true])
  })

describe("the launcher record beside the intent", () => {
  it.effect("counts runs of the listing, not constructions", () =>
    withHarness({}, builtOnceRunTwice),
  )
  it.effect("is not taken or appended for a launch refused before it", () =>
    withHarness({}, refusedBeforeIntent),
  )
  it.effect("follows the task review's intent in its append", () =>
    withHarness({}, reviewRecorded),
  )
})
