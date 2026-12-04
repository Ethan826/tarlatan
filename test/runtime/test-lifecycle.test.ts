// The life cycle of a run (A1, C7, C14; dogfood-10 rulings 6 to 8; review
// findings F1 to F3), driven by hand: events go on the queue at chosen
// times of the test clock, and the handle records each signal with the
// time it was sent and answers whether it was delivered. No process is
// started or signaled here.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Fiber, MutableRef, Option } from "effect"
import { TestClock } from "effect/testing"
import { TestDidNotStart } from "../../src/domain/test-runs.ts"
import {
  CommandExited,
  CommandUnstarted,
  RunEnded,
  RunGroupSurvived,
  RunStoppedAtLimit,
} from "../../src/domain/test-holder.ts"
import { classifyRun } from "../../src/features/test-outcome.ts"
import {
  ChannelClosed,
  type GroupSignal,
  HolderExited,
} from "../../src/runtime/test-events.ts"
import {
  started,
  arrive,
  allDelivered,
  signalsOf,
} from "./test-lifecycle-fixtures.ts"

/** No platform signal names: no verdict here prints one. */
const noSignalNames = {}

/** SIGTERM fails, as when the group is already gone; SIGKILL is delivered. */
const onlySigkillDelivered = (signal: GroupSignal) => signal !== "SIGTERM"

describe("the limit's SIGTERM (F1)", () => {
  it.effect("is TIMED OUT only when the limit's SIGTERM was delivered", () =>
    Effect.gen(function* () {
      const run = yield* started(allDelivered)
      yield* TestClock.adjust(2000)
      yield* arrive(run.events, new ChannelClosed())
      yield* arrive(run.events, new HolderExited())
      const ended = yield* Fiber.join(run.fiber)
      expect(ended).toEqual(new RunStoppedAtLimit({ limitSignalSent: true }))
      expect(
        classifyRun({
          name: "unit",
          timeLimitSeconds: 2,
          run: ended,
          interruption: Option.none(),
          signalNumbers: noSignalNames,
        }).line,
      ).toBe("tl-test unit: TIMED OUT after 2s")
    }),
  )

  it.effect(
    "is not TIMED OUT when the limit's SIGTERM failed and the channel closed " +
      "with no end report",
    () =>
      Effect.gen(function* () {
        const run = yield* started(onlySigkillDelivered)
        yield* TestClock.adjust(2000)
        expect(MutableRef.get(run.sent)).toEqual([
          { signal: "SIGTERM", at: 2000 },
        ])
        yield* arrive(run.events, new ChannelClosed())
        yield* arrive(run.events, new HolderExited())
        const ended = yield* Fiber.join(run.fiber)
        expect(ended).toEqual(new RunStoppedAtLimit({ limitSignalSent: false }))
        const verdict = classifyRun({
          name: "unit",
          timeLimitSeconds: 2,
          run: ended,
          interruption: Option.none(),
          signalNumbers: noSignalNames,
        })
        expect([verdict.line, verdict.exitCode]).toEqual([
          "tl-test unit: KILLED (the run's holder died before reporting)",
          2,
        ])
        expect(signalsOf(run.sent)).toEqual(["SIGTERM"])
      }),
  )
})

describe("the holder's exit confirms the cleanup (F2)", () => {
  it.effect(
    "does not return after SIGKILL until the holder's exit is reported",
    () =>
      Effect.gen(function* () {
        const run = yield* started(allDelivered)
        yield* arrive(run.events, new CommandExited({ code: 0 }))
        yield* TestClock.adjust(1000)
        expect(MutableRef.get(run.sent)).toEqual([
          { signal: "SIGTERM", at: 0 },
          { signal: "SIGKILL", at: 1000 },
        ])
        expect(MutableRef.get(run.done)).toBe(false)
        yield* TestClock.adjust(500)
        expect(MutableRef.get(run.done)).toBe(false)
        yield* arrive(run.events, new HolderExited())
        expect(yield* Fiber.join(run.fiber)).toEqual(
          new RunEnded({
            end: new CommandExited({ code: 0 }),
            limitSignalFirst: false,
            elapsedMillis: 0,
          }),
        )
      }),
  )

  it.effect(
    "gives no normal verdict when the holder's exit never comes within the " +
      "bound",
    () =>
      Effect.gen(function* () {
        const run = yield* started(allDelivered)
        yield* arrive(run.events, new CommandExited({ code: 0 }))
        yield* TestClock.adjust(1000)
        yield* TestClock.adjust(2000)
        const ended = yield* Fiber.join(run.fiber)
        expect(ended).toEqual(new RunGroupSurvived())
        const verdict = classifyRun({
          name: "unit",
          timeLimitSeconds: 2,
          run: ended,
          interruption: Option.none(),
          signalNumbers: noSignalNames,
        })
        expect([verdict.line, verdict.exitCode]).toEqual([
          "tl-test unit: KILLED (the run's group did not end after SIGKILL)",
          2,
        ])
      }),
  )

  it.effect(
    "is KILLED, not DID NOT START, when the command could not start and the " +
      "holder's exit never comes (F5 of correction 3)",
    () =>
      Effect.gen(function* () {
        const run = yield* started(allDelivered)
        yield* arrive(
          run.events,
          new CommandUnstarted({ reason: "spawn ENOENT" }),
        )
        expect(signalsOf(run.sent)).toEqual(["SIGKILL"])
        yield* TestClock.adjust(1999)
        expect(MutableRef.get(run.done)).toBe(false)
        yield* TestClock.adjust(1)
        const ended = yield* Fiber.join(run.fiber)
        expect(ended).toEqual(new RunGroupSurvived())
        const verdict = classifyRun({
          name: "unit",
          timeLimitSeconds: 2,
          run: ended,
          interruption: Option.none(),
          signalNumbers: noSignalNames,
        })
        expect([verdict.line, verdict.exitCode]).toEqual([
          "tl-test unit: KILLED (the run's group did not end after SIGKILL)",
          2,
        ])
      }),
  )

  it.effect(
    "is DID NOT START when the command could not start and the holder's exit " +
      "is reported",
    () =>
      Effect.gen(function* () {
        const run = yield* started(allDelivered)
        yield* arrive(
          run.events,
          new CommandUnstarted({ reason: "spawn ENOENT" }),
        )
        yield* arrive(run.events, new HolderExited())
        const failure = yield* Effect.flip(Fiber.join(run.fiber))
        expect(failure).toBeInstanceOf(TestDidNotStart)
        expect(failure.reason).toBe(
          "the command could not start (spawn ENOENT)",
        )
      }),
  )

  it.effect("sends no signal once the holder's exit is reported", () =>
    Effect.gen(function* () {
      const run = yield* started(allDelivered)
      yield* arrive(run.events, new CommandExited({ code: 0 }))
      yield* arrive(run.events, new HolderExited())
      yield* TestClock.adjust(5000)
      yield* Fiber.join(run.fiber)
      expect(MutableRef.get(run.sent)).toEqual([{ signal: "SIGTERM", at: 0 }])
    }),
  )
})
