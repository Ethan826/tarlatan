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
  Schema,
} from "effect"
import type { Scope } from "effect"
import { type HolderChild, type ReportChannel, spawn } from "node:child_process"
import {
  type EndedRun,
  HolderRequestJson,
  TestDidNotStart,
  testLimits,
} from "../domain/test-runs.ts"
import {
  ChannelClosed,
  completeLines,
  type GroupHandle,
  type GroupSignal,
  HolderExited,
  HolderUnspawned,
  InterruptReceived,
  monotonicMillis,
  reportIn,
  type RunEvent,
} from "./test-events.ts"
import { superviseRun } from "./test-lifecycle.ts"

/** The signals that interrupt `tl-test` (design ruling 7). */
type InterruptSignal = "SIGTERM" | "SIGINT" | "SIGHUP"

/**
 * The interruption watch, installed for the whole of `tl-test`'s work
 * and removed after the result line is printed: the first signal
 * received, if any, and the queue every event of the run arrives on.
 */
export interface RunWatch {
  /** The first interrupting signal `tl-test` received, if any. */
  readonly received: MutableRef.MutableRef<Option.Option<string>>
  /** Every event of the run, in order of arrival, signals included. */
  readonly events: Queue.Queue<RunEvent>
  /** The handler registered for each interrupting signal, removed when the scope closes. */
  readonly listener: (signal: string) => void
}

/**
 * One run to start: Node's absolute path and the holder's script, the
 * command's argv (program first), directory and whole environment, the
 * run's directory, the output file's descriptor, the time limit and the
 * two graces, in seconds, each at most 10 (ruling 6).
 */
export interface GroupStart {
  readonly node: string
  readonly holderScript: string
  readonly argv: Arr.NonEmptyReadonlyArray<string>
  readonly cwd: string
  readonly env: Readonly<Record<string, string>>
  readonly runDirectory: string
  readonly outputDescriptor: number
  readonly timeLimitSeconds: number
  readonly graceAfterExitSeconds: number
  readonly graceAtEndSeconds: number
}

/** A started holder: its pid when it has one, and whether Node has reported its exit. */
interface StartedHolder {
  readonly pid: Option.Option<number>
  readonly exited: MutableRef.MutableRef<boolean>
}

/** The interrupting signals `tl-test` handles (ruling 8). */
const interruptSignals: ReadonlyArray<InterruptSignal> = [
  "SIGTERM",
  "SIGINT",
  "SIGHUP",
]

/** The holder's environment: empty, since Node needs no variable to start, and no `NODE_*` (ruling 5). */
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

/** Removes the watch's listener from each interrupting signal, restoring Node's default. */
const removeWatch = (watch: RunWatch): Effect.Effect<void> =>
  Effect.sync(() => {
    Arr.forEach(interruptSignals, (signal) =>
      process.off(signal, watch.listener),
    )
  })

/** Passes when both graces are within 0 to 10 seconds (A14, ruling 6). */
const refuseLongGrace = (
  start: GroupStart,
): Effect.Effect<void, TestDidNotStart> =>
  Arr.every(
    [start.graceAfterExitSeconds, start.graceAtEndSeconds],
    isAllowedGrace,
  )
    ? Effect.void
    : Effect.fail(
        new TestDidNotStart({
          reason: `a grace above ${String(testLimits.maxGraceSeconds)} seconds`,
        }),
      )

/** Whether a grace in seconds lies within 0 to the most allowed. */
const isAllowedGrace = (seconds: number): boolean =>
  seconds >= 0 && seconds <= testLimits.maxGraceSeconds

/** The holder's request as one line of JSON. */
const encodedRequest = (
  start: GroupStart,
): Effect.Effect<string, TestDidNotStart> =>
  Effect.mapError(
    Effect.map(
      Effect.fromResult(
        Schema.encodeResult(HolderRequestJson)({
          argv: start.argv,
          cwd: start.cwd,
          env: start.env,
        }),
      ),
      (line) => `${line}\n`,
    ),
    () =>
      new TestDidNotStart({
        reason: "the command could not be encoded for the holder",
      }),
  )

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

/** Listens for the holder's failure to start and its exit, attaches its channel, and returns its pid. */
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

/** Sends the request over fd 3 and puts each report, and the channel's close, on the queue. */
const attachChannel = (
  channel: ReportChannel,
  request: string,
  events: Queue.Queue<RunEvent>,
): boolean => {
  const pending = MutableRef.make("")
  channel.setEncoding("utf8")
  channel.on("data", (chunk: string) => {
    Arr.forEach(completeLines(pending, chunk), offerReport(events))
  })
  channel.on("error", ignoreChannelError)
  channel.on("close", () => {
    Queue.offerUnsafe(events, new ChannelClosed())
  })
  return channel.write(request)
}

/** Puts one line on the queue when it decodes as a holder report; any other line is ignored. */
const offerReport = (events: Queue.Queue<RunEvent>) => (line: string) => {
  const report = reportIn(line)
  if (Result.isSuccess(report)) Queue.offerUnsafe(events, report.success)
}

/** An error on the channel is followed by its close, which the run handles. */
const ignoreChannelError = (): void => undefined

/** A thrown value's message. */
const reasonOf = (cause: unknown): string =>
  Predicate.hasProperty(cause, "message") && Predicate.isString(cause.message)
    ? cause.message
    : unknownReason
