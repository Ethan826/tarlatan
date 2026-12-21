// The waits of a `tl-test` run's end: the grace after SIGTERM that takes
// events until its deadline, the SIGKILL unless the holder is gone and the
// bounded wait for the holder's exit (F2, F3). They run on the monotonic
// clock, so a test clock moves them. test-lifecycle.ts decides when to
// start each.
import { Boolean, Duration, Effect, Option, Queue, Ref } from "effect"
import { constVoid } from "effect/Function"
import {
  type GroupHandle,
  monotonicMillis,
  type RunEvent,
  type RunTiming,
} from "./test-events.ts"
import {
  type Ending,
  holderGone,
  isFirstInterruption,
  recorded,
} from "./test-ending.ts"

/**
 * How long `tl-test` waits, after its SIGKILL or the channel's close, for
 * the holder's exit to be reported before it gives up on a normal verdict
 * (F2), in seconds. A killed holder is reaped within milliseconds.
 */
const holderExitWaitSeconds = 2

/** The accumulated events, current deadline and whether the wait ended. */
interface GraceRound {
  readonly ending: Ending
  readonly until: number
  readonly done: boolean
}

/**
 * Takes events until `until`, keeping what they say, and stops early when
 * the holder is gone. The first interruption sends SIGTERM again and
 * moves `until` to at least the grace at the end from its arrival (F3).
 */
export const watchGrace = (
  handle: GroupHandle,
  timing: RunTiming,
  until: number,
  ending: Ending,
): Effect.Effect<Ending> =>
  Effect.gen(function* () {
    const current = yield* Ref.make<GraceRound>({ ending, until, done: false })
    yield* Effect.whileLoop({
      while: () => !Ref.getUnsafe(current).done,
      body: () => graceStep(handle, timing, current),
      step: constVoid,
    })
    return Ref.getUnsafe(current).ending
  })

/** Reads one event before the current grace deadline and records it. */
const graceStep = (
  handle: GroupHandle,
  timing: RunTiming,
  current: Ref.Ref<GraceRound>,
) =>
  Effect.gen(function* () {
    const round = yield* Ref.get(current)
    const event = yield* nextEventBefore(handle.events, round.until)
    const next = yield* Option.match(event, {
      onNone: () => Effect.succeed({ ...round, done: true }),
      onSome: (arrived) =>
        Effect.flatMap(monotonicMillis, (now) =>
          afterGraceEvent(
            handle,
            timing,
            round,
            recorded(round.ending, arrived, now),
            now,
          ),
        ),
    })
    yield* Ref.set(current, next)
  })

/**
 * SIGKILL to the group unless the holder is gone, then the bounded wait for the
 * holder's exit (F2).
 */
export const killAndConfirm = (
  handle: GroupHandle,
  ending: Ending,
): Effect.Effect<Ending> =>
  Effect.andThen(
    holderGone(ending) ? Effect.void : handle.signal("SIGKILL"),
    Effect.flatMap(monotonicMillis, (now) =>
      awaitHolderExit(
        handle.events,
        now + millisOf(holderExitWaitSeconds),
        ending,
      ),
    ),
  )

/** Seconds as milliseconds. */
export const millisOf = (seconds: number): number =>
  Duration.toMillis(Duration.seconds(seconds))

/** The next event, or none when `deadline` (milliseconds) passes first. */
export const nextEventBefore = (
  events: Queue.Queue<RunEvent>,
  deadline: number,
) =>
  Effect.flatMap(monotonicMillis, (now) =>
    Effect.timeoutOption(
      Queue.take(events),
      Duration.millis(Math.max(0, deadline - now)),
    ),
  )

/**
 * Goes on with the grace after one event, extended and with SIGTERM again on
 * the first interruption.
 */
const afterGraceEvent = (
  handle: GroupHandle,
  timing: RunTiming,
  before: GraceRound,
  after: Ending,
  now: number,
): Effect.Effect<GraceRound> =>
  Boolean.match(holderGone(after), {
    onTrue: () => Effect.succeed({ ...before, ending: after, done: true }),
    onFalse: () =>
      Boolean.match(isFirstInterruption(before.ending, after), {
        onTrue: () =>
          Effect.andThen(
            handle.signal("SIGTERM"),
            Effect.succeed({
              ending: after,
              until: Math.max(
                before.until,
                now + millisOf(timing.graceAtEndSeconds),
              ),
              done: false,
            }),
          ),
        onFalse: () => Effect.succeed({ ...before, ending: after }),
      }),
  })

/**
 * Takes events until the holder's exit is reported or `until` passes, keeping
 * what they say.
 */
const awaitHolderExit = (
  events: Queue.Queue<RunEvent>,
  until: number,
  ending: Ending,
): Effect.Effect<Ending> =>
  Effect.gen(function* () {
    const current = yield* Ref.make<GraceRound>({
      ending,
      until,
      done: ending.holderExited,
    })
    yield* Effect.whileLoop({
      while: () => !Ref.getUnsafe(current).done,
      body: () => holderExitStep(events, current),
      step: constVoid,
    })
    return Ref.getUnsafe(current).ending
  })

/** Records one event until the holder exits or the deadline passes. */
const holderExitStep = (
  events: Queue.Queue<RunEvent>,
  current: Ref.Ref<GraceRound>,
) =>
  Effect.gen(function* () {
    const round = yield* Ref.get(current)
    const event = yield* nextEventBefore(events, round.until)
    const next = yield* Option.match(event, {
      onNone: () => Effect.succeed({ ...round, done: true }),
      onSome: (arrived) =>
        Effect.map(monotonicMillis, (now) => {
          const ending = recorded(round.ending, arrived, now)
          return { ...round, ending, done: ending.holderExited }
        }),
    })
    yield* Ref.set(current, next)
  })
