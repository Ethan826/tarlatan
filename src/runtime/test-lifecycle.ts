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
import { Effect, Match, Option, Ref } from "effect"
import { constVoid } from "effect/Function"
import { TestDidNotStart } from "../domain/test-runs.ts"
import {
  type CommandEnd,
  type EndedRun,
  RunGroupSurvived,
} from "../domain/test-holder.ts"
import {
  type GroupHandle,
  monotonicMillis,
  type RunEvent,
  type RunTiming,
} from "./test-events.ts"
import {
  killAndConfirm,
  millisOf,
  nextEventBefore,
  watchGrace,
} from "./test-grace.ts"
import { endedRun, type Ending, nothingYet, withEnd } from "./test-ending.ts"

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
  Effect.gen(function* () {
    const current = yield* Ref.make<Option.Option<EndedRun>>(Option.none())
    yield* Effect.whileLoop({
      while: () => Option.isNone(Ref.getUnsafe(current)),
      body: () => runningStep(handle, timing, deadline, current),
      step: constVoid,
    })
    return yield* Effect.orDie(Effect.fromOption(Ref.getUnsafe(current)))
  })

/** Reads and acts on one event, continuing when the command started. */
const runningStep = (
  handle: GroupHandle,
  timing: RunTiming,
  deadline: number,
  current: Ref.Ref<Option.Option<EndedRun>>,
) =>
  Effect.gen(function* () {
    const event = yield* nextEventBefore(handle.events, deadline)
    const ended = yield* Option.match(event, {
      onNone: () => Effect.map(atLimit(handle, timing), Option.some),
      onSome: (arrived) =>
        Match.value(arrived).pipe(
          Match.tag("CommandStarted", () =>
            Effect.succeed(Option.none<EndedRun>()),
          ),
          Match.orElse((ended) =>
            Effect.map(onRunningEvent(handle, timing, ended), Option.some),
          ),
        ),
    })
    yield* Ref.set(current, ended)
  })

/** What the run does on each event before the command has ended. */
const onRunningEvent = (
  handle: GroupHandle,
  timing: RunTiming,
  event: Exclude<RunEvent, { readonly _tag: "CommandStarted" }>,
): Effect.Effect<EndedRun, TestDidNotStart> =>
  Match.valueTags(event, {
    CommandExited: (end) => afterEnd(handle, timing, end),
    CommandSignaled: (end) => afterEnd(handle, timing, end),
    CommandUnstarted: (unstarted) => commandUnstarted(handle, unstarted.reason),
    HolderUnspawned: (unspawned) => holderUnspawned(unspawned.reason),
    ChannelClosed: () =>
      finished(handle, timing, { ...nothingYet, channelClosed: true }),
    HolderExited: () =>
      finished(handle, timing, { ...nothingYet, holderExited: true }),
    InterruptReceived: (interrupt) =>
      interruptedEarly(handle, timing, interrupt.signal),
  })

/**
 * A command that could not start: the holder is killed and its exit
 * confirmed, then the run ends as {@link unstartedRun} says.
 */
const commandUnstarted = (handle: GroupHandle, reason: string) =>
  Effect.flatMap(killAndConfirm(handle, nothingYet), (confirmed) =>
    unstartedRun(confirmed, reason),
  )

/** The holder could not start: the run did not start. */
const holderUnspawned = (
  reason: string,
): Effect.Effect<EndedRun, TestDidNotStart> =>
  Effect.fail(
    new TestDidNotStart({ reason: `the holder could not start (${reason})` }),
  )

/**
 * An interruption before the command ended: SIGTERM, the grace at the end,
 * SIGKILL (ruling 8).
 */
const interruptedEarly = (
  handle: GroupHandle,
  timing: RunTiming,
  signal: string,
) =>
  terminate(
    handle,
    timing,
    { ...nothingYet, interruption: Option.some(signal) },
    timing.graceAtEndSeconds,
  )

/**
 * A command that could not start, once its holder was killed: DID NOT START
 * when the holder's exit was reported, else {@link RunGroupSurvived} (R3(a);
 * correction 3, F5).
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

/**
 * The command ended on its own: SIGTERM, the grace after exit, SIGKILL (ruling
 * 6).
 */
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

/**
 * The time limit passed first: SIGTERM, whose delivery is kept (F1), the grace
 * at the end, SIGKILL.
 */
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

/**
 * Waits the grace of `seconds` from now, then kills the group and waits for the
 * holder's exit.
 */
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

/**
 * SIGKILL unless the holder is gone, the bounded wait for its exit, and how the
 * run ended.
 */
const finished = (
  handle: GroupHandle,
  timing: RunTiming,
  ending: Ending,
): Effect.Effect<EndedRun> =>
  Effect.map(killAndConfirm(handle, ending), (confirmed) =>
    endedRun(timing, confirmed),
  )
