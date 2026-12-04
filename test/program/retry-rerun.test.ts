// `retry` reruns over a scripted restorer: the rerun appends one result, a
// crash after the request is redone, and an unappendable request holds nothing.
// Split from retry.test.ts; its full header is in retry-held-refusals.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import {
  ProjectLogError,
  RetryIncomplete,
  RetryRequested,
  StepRetried,
} from "../../src/domain/events.ts"
import { Interrupted, OpenNoAttempt } from "../../src/domain/session-state.ts"
import { foldSession } from "../../src/features/session.ts"
import { RetryHeld } from "../../src/program/session-errors.ts"
import { status } from "../../src/program/status.ts"
import { eventsOf, logBatch, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { failsWith, refusedFor } from "./session-steps.ts"
import {
  retried,
  failAppendOf,
  plainImplement,
  endedImplement,
  count,
  restoreSteps,
  lastEvent,
  firstOf,
  incompleteRestore,
} from "./retry-fixtures.ts"

const rerunAppendsOneResult = (harness: Harness) =>
  Effect.gen(function* () {
    const intent = yield* endedImplement(harness)
    const before = yield* lastEvent(harness)
    harness.restorerScript.results = [incompleteRestore]
    failsWith(yield* Effect.exit(retried(harness)), Schema.is(RetryHeld))
    const request = yield* firstOf(harness, Schema.is(RetryRequested))
    const incomplete = yield* firstOf(harness, Schema.is(RetryIncomplete))
    harness.trace.length = 0
    const result = yield* retried(harness)
    expect(result).toMatchObject({
      _tag: "StepRetried",
      endedOpId: intent.opId,
    })
    expect(harness.trace).toMatchObject([logBatch("StepRetried")])
    const events = yield* eventsOf(harness)
    expect(count(events, Schema.is(RetryRequested))).toBe(1)
    expect(count(events, Schema.is(StepRetried))).toBe(1)
    expect(restoreSteps(harness)).toEqual([
      ["precheck", before],
      ["apply", request],
      ["precheck", incomplete],
      ["apply", incomplete],
    ])
    expect(foldSession(events).state).toBeInstanceOf(OpenNoAttempt)
  })

const crashRedone = (harness: Harness) =>
  Effect.gen(function* () {
    yield* endedImplement(harness)
    const before = yield* lastEvent(harness)
    failAppendOf(harness, Schema.is(StepRetried))
    const exit = yield* Effect.exit(retried(harness))
    failsWith(exit, Schema.is(ProjectLogError))
    const crashed = yield* eventsOf(harness)
    expect(Option.exists(Arr.last(crashed), Schema.is(RetryRequested))).toBe(
      true,
    )
    const request = yield* firstOf(harness, Schema.is(RetryRequested))
    yield* refusedFor(harness, plainImplement(harness), [
      "RestoreHeld",
      "WrongState",
    ])
    harness.trace.length = 0
    yield* retried(harness)
    expect(harness.trace).toMatchObject([logBatch("StepRetried")])
    const events = yield* eventsOf(harness)
    expect(count(events, Schema.is(RetryRequested))).toBe(1)
    expect(count(events, Schema.is(StepRetried))).toBe(1)
    expect(restoreSteps(harness)).toEqual([
      ["precheck", before],
      ["apply", request],
      ["precheck", request],
      ["apply", request],
    ])
    expect(foldSession(events).state).toBeInstanceOf(OpenNoAttempt)
  })

/**
 * A request that cannot be appended stops the command before the restore
 * (task review finding F3): the pre-check ran, the restore never did, the
 * log holds no request and the session is not held; a later retry then
 * runs whole, the restore after its committed request.
 */
const requestAppendFails = (harness: Harness) =>
  Effect.gen(function* () {
    yield* endedImplement(harness)
    const before = yield* eventsOf(harness)
    const lastBefore = yield* lastEvent(harness)
    failAppendOf(harness, Schema.is(RetryRequested))
    failsWith(yield* Effect.exit(retried(harness)), Schema.is(ProjectLogError))
    expect(restoreSteps(harness)).toEqual([["precheck", lastBefore]])
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(foldSession(before).state).toBeInstanceOf(Interrupted)
    expect((yield* status(harness.status)).heldRestore).toEqual(Option.none())
    yield* retried(harness)
    const request = yield* firstOf(harness, Schema.is(RetryRequested))
    expect(restoreSteps(harness)).toEqual([
      ["precheck", lastBefore],
      ["precheck", lastBefore],
      ["apply", request],
    ])
    const events = yield* eventsOf(harness)
    expect(count(events, Schema.is(RetryRequested))).toBe(1)
    expect(count(events, Schema.is(StepRetried))).toBe(1)
  })

describe("retry over a scripted restorer", () => {
  it.effect("the rerun appends no request and one result", () =>
    withHarness({}, rerunAppendsOneResult),
  )
  it.effect(
    "a crash after RetryRequested is redone by the rerun, with one " +
      "request and one StepRetried",
    () => withHarness({}, crashRedone),
  )
  it.effect(
    "a request that cannot be appended runs no restore and holds nothing",
    () => withHarness({}, requestAppendFails),
  )
})
