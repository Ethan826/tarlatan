// Shared steps of the test-lifecycle tests: the signals sent, a started run,
// arrivals and the signals delivered.
// Split from test-lifecycle.test.ts; its full header is in
// test-lifecycle.test.ts.
import { Clock, Effect, MutableRef, Queue } from "effect"
import { TestClock } from "effect/testing"
import {
  type GroupSignal,
  monotonicMillis,
  type RunEvent,
} from "../../src/runtime/test-events.ts"
import { superviseRun } from "../../src/runtime/test-lifecycle.ts"

/** The run's timing: a 2-second limit, a 1-second grace after exit and a
 * 5-second grace at the end. */
const timing = {
  startedAt: 0,
  timeLimitSeconds: 2,
  graceAfterExitSeconds: 1,
  graceAtEndSeconds: 5,
}

/** One signal the handle was asked to send, and when. */
export interface Sent {
  readonly signal: GroupSignal
  readonly at: number
}

/**
 * Starts the life cycle on a recording handle whose signals are delivered
 * when `delivered` says so; returns the queue, the signals asked for, a
 * flag set when the life cycle returned, and its fiber.
 */
export const started = (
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

/** Puts `event` on the queue and lets the life cycle act on it, the clock
 * unmoved. */
export const arrive = (events: Queue.Queue<RunEvent>, event: RunEvent) =>
  Effect.andThen(Queue.offer(events, event), TestClock.adjust(0))

/** Every signal delivered. */
export const allDelivered = () => true

/** The signals asked for so far, without their times. */
export const signalsOf = (sent: MutableRef.MutableRef<ReadonlyArray<Sent>>) =>
  MutableRef.get(sent).map((each) => each.signal)
