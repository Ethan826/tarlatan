// Bounding a `tl-test` run (design, "The runner, `tl-test`", steps 2 to 5;
// A1, C5, C7, C14; dogfood-10 rulings 5, 6 and 8). The run's process group
// is led by a holder (test-holder.ts) that `tl-test` starts as a new
// session under Node, with an empty environment, stdin from /dev/null,
// the output file as stdout and stderr, and fd 3, a pipe, between them.
// `tl-test` sends the command over fd 3 and waits only for the holder's
// reports there and for the holder's exit, never for end of file on any
// output. This module holds the run's `process` access (ruling 9): the
// interruption watch, the holder's start and the one guarded `kill`.
// test-lifecycle.ts decides when to signal, through the handle built
// here, which signals only while the holder has not exited.
import {
  Array as Arr,
  Effect,
  MutableRef,
  Option,
  Predicate,
  Queue,
  Result,
} from "effect"
import type { Scope } from "effect"
import { type HolderChild, type ReportChannel, spawn } from "node:child_process"
import { type EndedRun, TestDidNotStart } from "../domain/test-runs.ts"
import {
  type GroupHandle,
  type GroupSignal,
  HolderExited,
  HolderUnspawned,
  InterruptReceived,
  monotonicMillis,
  type RunEvent,
} from "./test-events.ts"
import {
  channelClosed,
  channelData,
  ignoreChannelError,
} from "./test-group-channel.ts"
import { encodedRequest, refuseLongGrace } from "./test-group-request.ts"
import type { GroupStart, RunWatch, StartedHolder } from "./test-group-types.ts"
import { superviseRun } from "./test-lifecycle.ts"

export type { GroupStart, RunWatch } from "./test-group-types.ts"

/** The signals that interrupt `tl-test` (design ruling 7). */
type InterruptSignal = "SIGTERM" | "SIGINT" | "SIGHUP"

/** The interrupting signals `tl-test` handles (ruling 8). */
const interruptSignals: ReadonlyArray<InterruptSignal> = [
  "SIGTERM",
  "SIGINT",
  "SIGHUP",
]

/**
 * The holder's environment: empty, since Node needs no variable to start, and
 * no `NODE_*` (ruling 5).
 */
const holderEnvironment: Readonly<Record<string, string>> = {}

/** The index of the holder's fd 3, the channel, among its stdio. */
const channelIndex = 3

/** The reason recorded when a thrown value carries no message. */
const unknownReason = "unknown error"

/**
 * Installs the interruption watch for the scope (ruling 8): SIGTERM,
 * SIGINT and SIGHUP are recorded, the first kept, and each is put on the
 * run's queue. Removed when the scope closes, after the result line.
 */
export const watchInterruptions: Effect.Effect<RunWatch, never, Scope.Scope> =
  Effect.acquireRelease(
    Effect.flatMap(Queue.unbounded<RunEvent>(), (events) =>
      Effect.sync(() => installWatch(events)),
    ),
    (watch) => removeWatch(watch),
  )

/**
 * The guard on every signal (C14, ruling 5): a group may be signaled only
 * when its id is a whole number greater than 1 and equals the holder's
 * pid, so `kill(0)` and `kill(-1)` can never be sent.
 */
export const mayKillGroup = (groupId: number, holderPid: number): boolean =>
  Number.isSafeInteger(groupId) && groupId > 1 && groupId === holderPid

/**
 * Sends `signal` to the group `groupId` if {@link mayKillGroup} allows it;
 * true when it was sent. The only `kill` in `tl-test` and the holder.
 */
export const killGroup = (
  groupId: number,
  holderPid: number,
  signal: GroupSignal,
): boolean =>
  mayKillGroup(groupId, holderPid) &&
  Result.isSuccess(Result.try(() => process.kill(-groupId, signal)))

/**
 * Runs one command in its own group under a holder and ends the group
 * (design steps 2 to 5, ruling 6). Refuses a grace above 10 seconds.
 * Fails with {@link TestDidNotStart} when the holder or the command could
 * not start; otherwise says how the run ended (test-lifecycle.ts).
 */
export const runTestGroup = (
  start: GroupStart,
  watch: RunWatch,
): Effect.Effect<EndedRun, TestDidNotStart> =>
  Effect.gen(function* () {
    yield* refuseLongGrace(start)
    const request = yield* encodedRequest(start)
    const startedAt = yield* monotonicMillis
    const holder = yield* Effect.sync(() =>
      startHolder(start, request, watch.events),
    )
    return yield* superviseRun(handleOf(holder, watch.events), {
      startedAt,
      timeLimitSeconds: start.timeLimitSeconds,
      graceAfterExitSeconds: start.graceAfterExitSeconds,
      graceAtEndSeconds: start.graceAtEndSeconds,
    })
  })

/** Registers the listener for each interrupting signal. */
const installWatch = (events: Queue.Queue<RunEvent>): RunWatch => {
  const received = MutableRef.make(Option.none<string>())
  const listener = (signal: string) => {
    if (Option.isNone(MutableRef.get(received)))
      MutableRef.set(received, Option.some(signal))
    Queue.offerUnsafe(events, new InterruptReceived({ signal }))
  }
  Arr.forEach(interruptSignals, (signal) => process.on(signal, listener))
  return { received, events, listener }
}

/**
 * Removes the watch's listener from each interrupting signal, restoring Node's
 * default.
 */
const removeWatch = (watch: RunWatch): Effect.Effect<void> =>
  Effect.sync(() => {
    Arr.forEach(interruptSignals, (signal) =>
      process.off(signal, watch.listener),
    )
  })

/**
 * The life cycle's handle on a started holder: its events, and SIGTERM or
 * SIGKILL to its group through the guard, sent only while Node has not
 * reported the holder's exit, so its pid cannot have been reused (C14).
 */
const handleOf = (
  holder: StartedHolder,
  events: Queue.Queue<RunEvent>,
): GroupHandle => ({
  events,
  signal: (signal) =>
    Effect.sync(() =>
      Option.match(holder.pid, {
        onNone: () => false,
        onSome: (pid) =>
          !MutableRef.get(holder.exited) && killGroup(pid, pid, signal),
      }),
    ),
})

/**
 * Starts the holder as a new session and group leader. A start that
 * throws, or fails later, is put on the queue as {@link HolderUnspawned}.
 */
const startHolder = (
  start: GroupStart,
  request: string,
  events: Queue.Queue<RunEvent>,
): StartedHolder => {
  const exited = MutableRef.make(false)
  const spawned = Result.try(() =>
    spawn(start.node, [start.holderScript], {
      cwd: start.runDirectory,
      env: holderEnvironment,
      detached: true,
      stdio: ["ignore", start.outputDescriptor, start.outputDescriptor, "pipe"],
    }),
  )
  if (Result.isFailure(spawned))
    Queue.offerUnsafe(
      events,
      new HolderUnspawned({ reason: reasonOf(spawned.failure) }),
    )
  const pid = Result.match(spawned, {
    onFailure: () => Option.none<number>(),
    onSuccess: (holder) => watchHolder(holder, request, events, exited),
  })
  return { pid, exited }
}

/**
 * Listens for the holder's failure to start and its exit, attaches its channel,
 * and returns its pid.
 */
const watchHolder = (
  holder: HolderChild,
  request: string,
  events: Queue.Queue<RunEvent>,
  exited: MutableRef.MutableRef<boolean>,
): Option.Option<number> => {
  holder.on("error", (error) => {
    Queue.offerUnsafe(events, new HolderUnspawned({ reason: error.message }))
  })
  holder.on("exit", () => {
    MutableRef.set(exited, true)
    Queue.offerUnsafe(events, new HolderExited())
  })
  Option.match(Option.fromNullishOr(holder.stdio[channelIndex]), {
    onNone: () =>
      Queue.offerUnsafe(
        events,
        new HolderUnspawned({ reason: "no channel to the holder" }),
      ),
    onSome: (channel) => attachChannel(channel, request, events),
  })
  return Option.fromNullishOr(holder.pid)
}

/** A thrown value's message. */
const reasonOf = (cause: unknown): string =>
  Predicate.hasProperty(cause, "message") && Predicate.isString(cause.message)
    ? cause.message
    : unknownReason

/**
 * Sends the request over fd 3 and puts each report, and the channel's close, on
 * the queue.
 */
const attachChannel = (
  channel: ReportChannel,
  request: string,
  events: Queue.Queue<RunEvent>,
): boolean => {
  channel.setEncoding("utf8")
  channel.on("data", channelData(events))
  channel.on("error", ignoreChannelError)
  channel.on("close", channelClosed(events))
  return channel.write(request)
}
