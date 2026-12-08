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
import { Array as Arr, Effect, MutableRef, Option, Queue, Result } from "effect"
import type { Scope } from "effect"
import { type HolderChild, type ReportChannel, spawn } from "node:child_process"
import { TestDidNotStart } from "../domain/test-runs.ts"
import { type EndedRun } from "../domain/test-holder.ts"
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
import {
  encodedRequest,
  refuseLongGrace,
  sentNowhere,
  startNoticed,
} from "./test-group-request.ts"
import { reasonOf } from "./thrown-reason.ts"
import type { GroupStart, RunWatch, StartedHolder } from "./test-group-types.ts"
import { superviseRun } from "./test-lifecycle.ts"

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
 * Calls `started` with a spawned holder's pid before the command is sent
 * to it (dogfood-26 ruling 5), so the command starts only once `started`
 * has succeeded; when `started` fails, the holder's group is killed with
 * nothing sent and the run fails as `started` did. Fails with
 * {@link TestDidNotStart} when the holder or the command could not start;
 * otherwise says how the run ended.
 */
export const runTestGroup = <E = never>(
  start: GroupStart,
  watch: RunWatch,
  started: (holderPid: number) => Effect.Effect<void, E> = () => Effect.void,
): Effect.Effect<EndedRun, TestDidNotStart | E> =>
  Effect.gen(function* () {
    yield* refuseLongGrace(start)
    const request = yield* encodedRequest(start)
    const holder = yield* Effect.sync(() => startHolder(start, watch.events))
    const handle = handleOf(holder, watch.events)
    yield* Effect.tapError(startNoticed(holder, started), () =>
      handle.signal("SIGKILL"),
    )
    const startedAt = yield* monotonicMillis
    yield* Effect.sync(() => holder.send(request))
    return yield* superviseRun(handle, {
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
 * Starts the holder as a new session and group leader, its channel
 * attached and nothing sent on it yet. A start that throws, or fails
 * later, is put on the queue as {@link HolderUnspawned}.
 */
const startHolder = (
  start: GroupStart,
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
  return Result.match(spawned, {
    onFailure: () => ({ pid: Option.none(), exited, send: sentNowhere }),
    onSuccess: (holder) => watchHolder(holder, events, exited),
  })
}

/**
 * Listens for the holder's failure to start and its exit, attaches its
 * channel, and returns its pid and the send of the request over it.
 */
const watchHolder = (
  holder: HolderChild,
  events: Queue.Queue<RunEvent>,
  exited: MutableRef.MutableRef<boolean>,
): StartedHolder => {
  holder.on("error", (error) => {
    Queue.offerUnsafe(events, new HolderUnspawned({ reason: error.message }))
  })
  holder.on("exit", () => {
    MutableRef.set(exited, true)
    Queue.offerUnsafe(events, new HolderExited())
  })
  const channel = Option.fromNullishOr(holder.stdio[channelIndex])
  Option.match(channel, {
    onNone: () =>
      Queue.offerUnsafe(
        events,
        new HolderUnspawned({ reason: "no channel to the holder" }),
      ),
    onSome: (open) => {
      attachChannel(open, events)
    },
  })
  return {
    pid: Option.fromNullishOr(holder.pid),
    exited,
    send: (request) => Option.exists(channel, sentOver(request)),
  }
}

/** Sends `request` over a channel; false when its buffer is full. */
const sentOver = (request: string) => (channel: ReportChannel) =>
  channel.write(request)

/**
 * Puts each report on fd 3, and the channel's close, on the queue; the
 * request is sent later, through the started holder's `send`.
 */
const attachChannel = (
  channel: ReportChannel,
  events: Queue.Queue<RunEvent>,
): void => {
  channel.setEncoding("utf8")
  channel.on("data", channelData(events))
  channel.on("error", ignoreChannelError)
  channel.on("close", channelClosed(events))
}
