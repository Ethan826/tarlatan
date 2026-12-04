// The grace after exit and the wall clock: an interruption sends SIGTERM again
// once, and a clock moved back or forward does not cut the limit short.
// Split from test-lifecycle.test.ts; its full header is in
// test-lifecycle.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Fiber, MutableRef } from "effect"
import { TestClock } from "effect/testing"
import {
  CommandExited,
  CommandStarted,
  RunEnded,
  RunStoppedAtLimit,
} from "../../src/domain/test-holder.ts"
import {
  HolderExited,
  InterruptReceived,
} from "../../src/runtime/test-events.ts"
import {
  type Sent,
  started,
  arrive,
  allDelivered,
  signalsOf,
} from "./test-lifecycle-fixtures.ts"

/** An hour in milliseconds: how far the wall clock jumps in the F2 tests. */
const hourMillis = 3_600_000

/** The signals asked for so far, each with its time. */
const timedSignalsOf = (sent: MutableRef.MutableRef<ReadonlyArray<Sent>>) =>
  MutableRef.get(sent).map((each) => [each.signal, each.at])

describe("an interruption during the grace after exit (F3)", () => {
  it.effect(
    "sends SIGTERM again and waits the 5-second grace from the interruption " +
      "before SIGKILL",
    () =>
      Effect.gen(function* () {
        const run = yield* started(allDelivered)
        yield* arrive(run.events, new CommandExited({ code: 0 }))
        yield* TestClock.adjust(300)
        yield* arrive(run.events, new InterruptReceived({ signal: "SIGTERM" }))
        yield* TestClock.adjust(1000)
        expect(MutableRef.get(run.sent)).toEqual([
          { signal: "SIGTERM", at: 0 },
          { signal: "SIGTERM", at: 300 },
        ])
        yield* TestClock.adjust(3999)
        expect(MutableRef.get(run.sent)).toHaveLength(2)
        yield* TestClock.adjust(1)
        expect(MutableRef.get(run.sent)).toEqual([
          { signal: "SIGTERM", at: 0 },
          { signal: "SIGTERM", at: 300 },
          { signal: "SIGKILL", at: 5300 },
        ])
        yield* arrive(run.events, new HolderExited())
        yield* Fiber.join(run.fiber)
      }),
  )

  it.effect("extends the grace only once, for the first interruption", () =>
    Effect.gen(function* () {
      const run = yield* started(allDelivered)
      yield* arrive(run.events, new CommandExited({ code: 0 }))
      yield* arrive(run.events, new InterruptReceived({ signal: "SIGINT" }))
      yield* TestClock.adjust(4000)
      yield* arrive(run.events, new InterruptReceived({ signal: "SIGHUP" }))
      yield* TestClock.adjust(1000)
      expect(timedSignalsOf(run.sent)).toEqual([
        ["SIGTERM", 0],
        ["SIGTERM", 0],
        ["SIGKILL", 5000],
      ])
      yield* arrive(run.events, new HolderExited())
      yield* Fiber.join(run.fiber)
    }),
  )
})

describe("a wall-clock change between reports (F2 of correction 2)", () => {
  it.effect(
    "does not extend the time limit when the wall clock moves back",
    () =>
      Effect.gen(function* () {
        const wall = MutableRef.make(0)
        const run = yield* started(allDelivered, wall)
        yield* TestClock.adjust(1000)
        MutableRef.set(wall, -hourMillis)
        yield* arrive(run.events, new CommandStarted({ pid: 2 }))
        yield* TestClock.adjust(999)
        expect(MutableRef.get(run.sent)).toEqual([])
        yield* TestClock.adjust(1)
        expect(MutableRef.get(run.sent)).toEqual([
          { signal: "SIGTERM", at: 2000 },
        ])
        yield* TestClock.adjust(5000)
        expect(timedSignalsOf(run.sent)).toEqual([
          ["SIGTERM", 2000],
          ["SIGKILL", 7000],
        ])
        yield* arrive(run.events, new HolderExited())
        expect(yield* Fiber.join(run.fiber)).toEqual(
          new RunStoppedAtLimit({ limitSignalSent: true }),
        )
      }),
  )

  it.effect(
    "does not cut the grace after exit short when the wall clock moves forward",
    () =>
      Effect.gen(function* () {
        const wall = MutableRef.make(0)
        const run = yield* started(allDelivered, wall)
        yield* arrive(run.events, new CommandExited({ code: 0 }))
        yield* TestClock.adjust(300)
        MutableRef.set(wall, hourMillis)
        yield* arrive(run.events, new CommandStarted({ pid: 2 }))
        expect(signalsOf(run.sent)).toEqual(["SIGTERM"])
        yield* TestClock.adjust(699)
        expect(signalsOf(run.sent)).toEqual(["SIGTERM"])
        yield* TestClock.adjust(1)
        expect(timedSignalsOf(run.sent)).toEqual([
          ["SIGTERM", 0],
          ["SIGKILL", 1000],
        ])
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
})
