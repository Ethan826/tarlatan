// The life of a `tl-test` run after its holder started (design, "The
// runner, `tl-test`", step 5; A1, C7, C14; dogfood-10 rulings 6, 7 and 8;
// review findings F1 to F3). It reads the run's events (test-events.ts)
// from a queue and signals the group only through the handle it is given,
// so it holds no `process` access and runs under a test clock.
// When the command ends on its own: SIGTERM, the grace after exit,
// SIGKILL. At the time limit or on interruption: SIGTERM, the grace at
// the end, SIGKILL; an interruption during the grace after exit sends
// SIGTERM again and waits the grace at the end from then (F3). Every run
// then waits, bounded, for the holder's exit to be reported, and gives no
// normal verdict without it (F2). Whether the limit's SIGTERM was sent is
// kept for the classification (F1). Every deadline, grace and elapsed time
// is monotonic, so no wall-clock change moves them (F2 of correction 2).
import { Duration, Effect, Match, Option, Queue } from "effect"
import {
  type CommandEnd,
  type EndedRun,
  RunEnded,
  RunGroupSurvived,
  RunHolderDied,
  RunStoppedAtLimit,
  RunStoppedForInterruption,
  TestDidNotStart,
} from "../domain/test-runs.ts"
import {
  type GroupHandle,
  monotonicMillis,
  type RunEvent,
  type RunTiming,
} from "./test-events.ts"

/**
 * What the run has learned so far: the first end reported and when it
 * arrived (milliseconds), whether the limit's SIGTERM was sent (none
 * before the limit), the first interruption, and whether the channel
 * closed and the holder exited.
 */
interface Ending {
  readonly end: Option.Option<CommandEnd>
  readonly endedAt: number
  readonly limitSent: Option.Option<boolean>
  readonly interruption: Option.Option<string>
  readonly channelClosed: boolean
  readonly holderExited: boolean
}

/**
 * How long `tl-test` waits, after its SIGKILL or the channel's close, for
 * the holder's exit to be reported before it gives up on a normal verdict
 * (F2), in seconds. A killed holder is reaped within milliseconds.
 */
const holderExitWaitSeconds = 2

/** Nothing learned yet. */
const nothingYet: Ending = {
  end: Option.none(),
  endedAt: 0,
  limitSent: Option.none(),
  interruption: Option.none(),
  channelClosed: false,
  holderExited: false,
}

/**
 * Watches a started run to its end and ends its group (design step 5,
 * rulings 6 to 8). Fails with {@link TestDidNotStart} when the holder or
 * the command could not start; otherwise says how the run ended.
 */
export const superviseRun = (
  handle: GroupHandle,
  timing: RunTiming,
): Effect.Effect<EndedRun, TestDidNotStart> =>
  running(handle, timing, timing.startedAt + millisOf(timing.timeLimitSeconds))

/** Waits for the next event until the time limit, and acts on it (C7). */
const running = (
  handle: GroupHandle,
  timing: RunTiming,
  deadline: number,
): Effect.Effect<EndedRun, TestDidNotStart> =>
  Effect.flatMap(nextEventBefore(handle.events, deadline), (event) =>
    Option.match(event, {
      onNone: () => atLimit(handle, timing),
      onSome: (arrived) => onRunningEvent(handle, timing, deadline, arrived),
    }),
  )

/** What the run does on each event before the command has ended. */
const onRunningEvent = (
  handle: GroupHandle,
  timing: RunTiming,
  deadline: number,
  event: RunEvent,
): Effect.Effect<EndedRun, TestDidNotStart> =>
  Match.valueTags(event, {
    CommandStarted: () => running(handle, timing, deadline),
    CommandExited: (end) => afterEnd(handle, timing, end),
    CommandSignaled: (end) => afterEnd(handle, timing, end),
    CommandUnstarted: (unstarted) =>
      Effect.flatMap(killAndConfirm(handle, nothingYet), (confirmed) =>
        unstartedRun(confirmed, unstarted.reason),
      ),
    HolderUnspawned: (unspawned) =>
      Effect.fail(
        new TestDidNotStart({
          reason: `the holder could not start (${unspawned.reason})`,
        }),
      ),
    ChannelClosed: () =>
      finished(handle, timing, { ...nothingYet, channelClosed: true }),
    HolderExited: () =>
      finished(handle, timing, { ...nothingYet, holderExited: true }),
    InterruptReceived: (interrupt) =>
      terminate(
        handle,
        timing,
        { ...nothingYet, interruption: Option.some(interrupt.signal) },
        timing.graceAtEndSeconds,
      ),
  })

/**
 * A command that could not start, once its holder was killed: DID NOT
 * START when the holder's exit was reported, else {@link RunGroupSurvived} (R3(a); correction 3, F5).
 */
const unstartedRun = (
  confirmed: Ending,
  reason: string,
): Effect.Effect<EndedRun, TestDidNotStart> =>
  confirmed.holderExited
    ? Effect.fail(
        new TestDidNotStart({
          reason: `the command could not start (${reason})`,
        }),
      )
    : Effect.succeed(new RunGroupSurvived())

/** The command ended on its own: SIGTERM, the grace after exit, SIGKILL (ruling 6). */
const afterEnd = (
  handle: GroupHandle,
  timing: RunTiming,
  end: CommandEnd,
): Effect.Effect<EndedRun> =>
  Effect.flatMap(monotonicMillis, (now) =>
    terminate(
      handle,
      timing,
      withEnd(nothingYet, end, now),
      timing.graceAfterExitSeconds,
    ),
  )

/** The time limit passed first: SIGTERM, whose delivery is kept (F1), the grace at the end, SIGKILL. */
const atLimit = (
  handle: GroupHandle,
  timing: RunTiming,
): Effect.Effect<EndedRun> =>
  Effect.flatMap(handle.signal("SIGTERM"), (sent) =>
    graceThenKill(
      handle,
      timing,
      { ...nothingYet, limitSent: Option.some(sent) },
      timing.graceAtEndSeconds,
    ),
  )

/** SIGTERM to the group, then the grace of `seconds` and SIGKILL. */
const terminate = (
  handle: GroupHandle,
  timing: RunTiming,
  ending: Ending,
  seconds: number,
): Effect.Effect<EndedRun> =>
  Effect.andThen(
    handle.signal("SIGTERM"),
    graceThenKill(handle, timing, ending, seconds),
  )

/** Waits the grace of `seconds` from now, then kills the group and waits for the holder's exit. */
const graceThenKill = (
  handle: GroupHandle,
  timing: RunTiming,
  ending: Ending,
  seconds: number,
): Effect.Effect<EndedRun> =>
  Effect.flatMap(monotonicMillis, (now) =>
    Effect.flatMap(
      watchGrace(handle, timing, now + millisOf(seconds), ending),
      (seen) => finished(handle, timing, seen),
    ),
  )

/** SIGKILL unless the holder is gone, the bounded wait for its exit, and how the run ended. */
const finished = (
  handle: GroupHandle,
  timing: RunTiming,
  ending: Ending,
): Effect.Effect<EndedRun> =>
  Effect.map(killAndConfirm(handle, ending), (confirmed) =>
    endedRun(timing, confirmed),
  )

/**
 * Takes events until `until`, keeping what they say, and stops early when
 * the holder is gone. The first interruption sends SIGTERM again and
 * moves `until` to at least the grace at the end from its arrival (F3).
 */
const watchGrace = (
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

/** Goes on with the grace after one event, extended and with SIGTERM again on the first interruption. */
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

/** SIGKILL to the group unless the holder is gone, then the bounded wait for the holder's exit (F2). */
const killAndConfirm = (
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

/** Takes events until the holder's exit is reported or `until` passes, keeping what they say. */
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

/**
 * How the run ended, from what it learned (C7). Without the holder's exit
 * the group may be alive: {@link RunGroupSurvived}. Otherwise the first
 * end reported, then the limit, then the interruption, then the holder's
 * death with no report.
 */
const endedRun = (timing: RunTiming, ending: Ending): EndedRun =>
  !ending.holderExited
    ? new RunGroupSurvived()
    : Option.match(ending.end, {
        onSome: (end): EndedRun =>
          new RunEnded({
            end,
            limitSignalFirst: Option.getOrElse(ending.limitSent, () => false),
            elapsedMillis: ending.endedAt - timing.startedAt,
          }),
        onNone: () => withoutEnd(ending),
      })

/** How a run with no end reported ended: at the limit, interrupted, or with its holder dead. */
const withoutEnd = (ending: Ending): EndedRun =>
  Option.getOrElse(
    Option.orElse(
      Option.map(
        ending.limitSent,
        (sent): EndedRun => new RunStoppedAtLimit({ limitSignalSent: sent }),
      ),
      () =>
        Option.map(
          ending.interruption,
          (signal): EndedRun => new RunStoppedForInterruption({ signal }),
        ),
    ),
    (): EndedRun => new RunHolderDied(),
  )

/** What one event, arriving at `now`, adds to what the run learned. */
const recorded = (ending: Ending, event: RunEvent, now: number): Ending =>
  Match.valueTags(event, {
    CommandExited: (end) => withEnd(ending, end, now),
    CommandSignaled: (end) => withEnd(ending, end, now),
    InterruptReceived: (interrupt) => ({
      ...ending,
      interruption: Option.orElseSome(
        ending.interruption,
        () => interrupt.signal,
      ),
    }),
    ChannelClosed: () => ({ ...ending, channelClosed: true }),
    HolderExited: () => ({ ...ending, holderExited: true }),
    CommandStarted: () => ending,
    CommandUnstarted: () => ending,
    HolderUnspawned: () => ending,
  })

/** What the run learned, with `end` as the end if none was reported before, arrived at `now`. */
const withEnd = (ending: Ending, end: CommandEnd, now: number): Ending =>
  Option.isSome(ending.end)
    ? ending
    : { ...ending, end: Option.some(end), endedAt: now }

/** Whether the holder is gone or going: its channel closed or its exit was reported. No signal may follow. */
const holderGone = (ending: Ending): boolean =>
  ending.channelClosed || ending.holderExited

/** Whether `after` holds the run's first interruption and `before` none. */
const isFirstInterruption = (before: Ending, after: Ending): boolean =>
  Option.isNone(before.interruption) && Option.isSome(after.interruption)

/** Seconds as milliseconds. */
const millisOf = (seconds: number): number =>
  Duration.toMillis(Duration.seconds(seconds))

/** The next event, or none when `deadline` (milliseconds) passes first. */
const nextEventBefore = (events: Queue.Queue<RunEvent>, deadline: number) =>
  Effect.flatMap(monotonicMillis, (now) =>
    Effect.timeoutOption(
      Queue.take(events),
      Duration.millis(Math.max(0, deadline - now)),
    ),
  )
