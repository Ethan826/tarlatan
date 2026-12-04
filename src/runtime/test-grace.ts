// The waits of a `tl-test` run's end: the grace after SIGTERM that takes
// events until its deadline, the SIGKILL unless the holder is gone and the
// bounded wait for the holder's exit (F2, F3). They run on the monotonic
// clock, so a test clock moves them. test-lifecycle.ts decides when to
// start each.
import { Duration, Effect, Option, Queue } from "effect"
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
  Effect.flatMap(nextEventBefore(handle.events, until), (event) =>
    Option.match(event, {
      onNone: () => Effect.succeed(ending),
      onSome: (arrived) =>
        Effect.flatMap(monotonicMillis, (now) =>
          afterGraceEvent(
            handle,
            timing,
            until,
            ending,
            recorded(ending, arrived, now),
            now,
          ),
        ),
    }),
  )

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
  until: number,
  before: Ending,
  after: Ending,
  now: number,
): Effect.Effect<Ending> =>
  holderGone(after)
    ? Effect.succeed(after)
    : isFirstInterruption(before, after)
      ? Effect.andThen(
          handle.signal("SIGTERM"),
          watchGrace(
            handle,
            timing,
            Math.max(until, now + millisOf(timing.graceAtEndSeconds)),
            after,
          ),
        )
      : watchGrace(handle, timing, until, after)

/**
 * Takes events until the holder's exit is reported or `until` passes, keeping
 * what they say.
 */
const awaitHolderExit = (
  events: Queue.Queue<RunEvent>,
  until: number,
  ending: Ending,
): Effect.Effect<Ending> =>
  ending.holderExited
    ? Effect.succeed(ending)
    : Effect.flatMap(nextEventBefore(events, until), (event) =>
        Option.match(event, {
          onNone: () => Effect.succeed(ending),
          onSome: (arrived) =>
            Effect.flatMap(monotonicMillis, (now) =>
              awaitHolderExit(events, until, recorded(ending, arrived, now)),
            ),
        }),
      )
