// The life cycle of a run (A1, C7, C14; dogfood-10 rulings 6 to 8; review
// findings F1 to F3), driven by hand: events go on the queue at chosen
// times of the test clock, and the handle records each signal with the
// time it was sent and answers whether it was delivered. No process is
// started or signaled here.
import { describe, expect, it } from "@effect/vitest"
import { Clock, Effect, Fiber, MutableRef, Option, Queue } from "effect"
import { TestClock } from "effect/testing"
import {
  CommandExited,
  CommandStarted,
  CommandUnstarted,
  RunEnded,
  RunGroupSurvived,
  RunStoppedAtLimit,
  TestDidNotStart,
} from "../../src/domain/test-runs.ts"
import { classifyRun } from "../../src/features/test-outcome.ts"
import {
  ChannelClosed,
  type GroupSignal,
  HolderExited,
  InterruptReceived,
  monotonicMillis,
  type RunEvent,
} from "../../src/runtime/test-events.ts"
import { superviseRun } from "../../src/runtime/test-lifecycle.ts"

/** The run's timing: a 2-second limit, a 1-second grace after exit and a 5-second grace at the end. */
const timing = {
  startedAt: 0,
  timeLimitSeconds: 2,
  graceAfterExitSeconds: 1,
  graceAtEndSeconds: 5,
}

/** One signal the handle was asked to send, and when. */
interface Sent {
  readonly signal: GroupSignal
  readonly at: number
}

/**
 * Starts the life cycle on a recording handle whose signals are delivered
 * when `delivered` says so; returns the queue, the signals asked for, a
 * flag set when the life cycle returned, and its fiber.
 */
const started = (
  delivered: (signal: GroupSignal) => boolean,
  wall: MutableRef.MutableRef<number> = MutableRef.make(0),
) =>
  Effect.gen(function* () {
    const events = yield* Queue.unbounded<RunEvent>()
    const sent = MutableRef.make<ReadonlyArray<Sent>>([])
    const done = MutableRef.make(false)
    const signal = (asked: GroupSignal) =>
      Effect.map(monotonicMillis, (at) => {
        MutableRef.update(sent, (before) => [...before, { signal: asked, at }])
        return delivered(asked)
      })
    const testClock = yield* Clock.clockWith((clock) => Effect.succeed(clock))
    const fiber = yield* Effect.forkChild(
      Effect.provideService(
        Effect.tap(superviseRun({ events, signal }, timing), () =>
          Effect.sync(() => {
            MutableRef.set(done, true)
          }),
        ),
        Clock.Clock,
        wallShifted(testClock, wall),
      ),
    )
    return { events, sent, done, fiber }
  })

/** Nanoseconds in a millisecond. */
const nanosPerMilli = 1_000_000n

/**
 * The test clock with its wall-clock readings moved by `wall`
 * milliseconds, set at will, as when the system clock is corrected; its
 * monotonic time and its sleeps are the test clock's (F2 of correction 2).
 */
const wallShifted = (
  clock: Clock.Clock,
  wall: MutableRef.MutableRef<number>,
): Clock.Clock => {
  const millis = () => clock.currentTimeMillisUnsafe() + MutableRef.get(wall)
  const nanos = () =>
    clock.currentTimeNanosUnsafe() +
    BigInt(MutableRef.get(wall)) * nanosPerMilli
  return {
    currentTimeMillisUnsafe: millis,
    currentTimeMillis: Effect.sync(millis),
    currentTimeNanosUnsafe: nanos,
    currentTimeNanos: Effect.sync(nanos),
    monotonicTimeNanosUnsafe: () => clock.monotonicTimeNanosUnsafe(),
    monotonicTimeNanos: clock.monotonicTimeNanos,
    sleep: (duration) => clock.sleep(duration),
  }
}

/** An hour in milliseconds: how far the wall clock jumps in the F2 tests. */
const hourMillis = 3_600_000

/** No platform signal names: no verdict here prints one. */
const noSignalNames = {}

/** Puts `event` on the queue and lets the life cycle act on it, the clock unmoved. */
const arrive = (events: Queue.Queue<RunEvent>, event: RunEvent) =>
  Effect.andThen(Queue.offer(events, event), TestClock.adjust(0))

/** Every signal delivered. */
const allDelivered = () => true

/** SIGTERM fails, as when the group is already gone; SIGKILL is delivered. */
const onlySigkillDelivered = (signal: GroupSignal) => signal !== "SIGTERM"

/** The signals asked for so far, without their times. */
const signalsOf = (sent: MutableRef.MutableRef<ReadonlyArray<Sent>>) =>
  MutableRef.get(sent).map((each) => each.signal)

/** The signals asked for so far, each with its time. */
const timedSignalsOf = (sent: MutableRef.MutableRef<ReadonlyArray<Sent>>) =>
  MutableRef.get(sent).map((each) => [each.signal, each.at])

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
    "is not TIMED OUT when the limit's SIGTERM failed and the channel closed with no end report",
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
    "gives no normal verdict when the holder's exit never comes within the bound",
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
    "is KILLED, not DID NOT START, when the command could not start and the holder's exit never comes (F5 of correction 3)",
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
    "is DID NOT START when the command could not start and the holder's exit is reported",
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

describe("an interruption during the grace after exit (F3)", () => {
  it.effect(
    "sends SIGTERM again and waits the 5-second grace from the interruption before SIGKILL",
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
