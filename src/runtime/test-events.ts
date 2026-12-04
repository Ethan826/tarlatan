// What a `tl-test` run learns while it is under way, and the handle its
// life cycle signals through (design, "The runner, `tl-test`", steps 4
// and 5; A1, C14; dogfood-10 rulings 5 to 8). test-group.ts puts the
// events on the queue from Node's callbacks; test-lifecycle.ts takes
// them. Split from test-group.ts (review finding F11); no `process` here.
import {
  Array as Arr,
  Clock,
  Data,
  Duration,
  Effect,
  MutableRef,
  type Queue,
  Result,
  Schema,
  String as Str,
} from "effect"
import { constants } from "node:os"
import { type HolderReport, HolderReportJson } from "../domain/test-holder.ts"

/**
 * The platform's signal numbers by name, as Node gives them, in Node's
 * order: what Features names an exit status above 128 by (A11, review
 * finding F5 of correction 2). SIGXCPU is 24 on macOS and Linux alike.
 */
export const platformSignalNumbers: Readonly<Record<string, number>> =
  constants.signals

/**
 * The signals the holder ignores (dogfood-10 ruling 5, review finding F1
 * of correction 2): every catchable one whose default action ends or
 * stops a process on macOS or Linux, so a command that signals its own
 * group, as with `kill(0, SIGINT)`, cannot end the holder. Not SIGKILL
 * or SIGSTOP, which no process can catch. Not the fault signals SIGSEGV,
 * SIGBUS, SIGFPE and SIGILL either, which keep their default action (the
 * owner's ruling R4(c); correction 3, F2): a real fault in the holder
 * must end it rather than leave it spinning. So a command that sends one
 * of those, or SIGKILL, to its own group kills the holder, a stated blind
 * spot, and the run ends as KILLED (the run's holder died before
 * reporting).
 */
export const holderIgnoredSignals: ReadonlyArray<HolderIgnoredSignal> = [
  "SIGHUP",
  "SIGINT",
  "SIGQUIT",
  "SIGTRAP",
  "SIGABRT",
  "SIGUSR1",
  "SIGUSR2",
  "SIGPIPE",
  "SIGALRM",
  "SIGTERM",
  "SIGSTKFLT",
  "SIGTSTP",
  "SIGTTIN",
  "SIGTTOU",
  "SIGXCPU",
  "SIGXFSZ",
  "SIGVTALRM",
  "SIGPROF",
  "SIGIO",
  "SIGPOLL",
  "SIGPWR",
  "SIGSYS",
  "SIGEMT",
  "SIGLOST",
]

/**
 * Monotonic time in milliseconds, from an arbitrary origin (review
 * finding F2 of correction 2): the run's deadline, graces and elapsed
 * time are measured on it, so a change of the wall clock moves none of
 * them. A test clock moves it with `TestClock.adjust`.
 */
export const monotonicMillis: Effect.Effect<number> = Effect.map(
  Clock.monotonicTimeNanos,
  (nanos) => Duration.toMillis(Duration.nanos(nanos)),
)

/** Fd 3 closed: the holder is gone or going, and no report can follow. */
export class ChannelClosed extends Data.TaggedClass("ChannelClosed") {}

/**
 * The holder process exited, as Node reported when it reaped it: its group can
 * no longer be signaled.
 */
export class HolderExited extends Data.TaggedClass("HolderExited") {}

/** The holder itself could not be started, for `reason`. */
export class HolderUnspawned extends Data.TaggedClass("HolderUnspawned")<{
  readonly reason: string
}> {}

/** `tl-test` received `signal`: SIGTERM, SIGINT or SIGHUP (ruling 8). */
export class InterruptReceived extends Data.TaggedClass("InterruptReceived")<{
  readonly signal: string
}> {}

/** What `tl-test` learns while a run is under way, in order of arrival. */
export type RunEvent =
  | HolderReport
  | ChannelClosed
  | HolderExited
  | HolderUnspawned
  | InterruptReceived

/** A signal `tl-test` or the holder may send to the holder's group. */
export type GroupSignal = "SIGTERM" | "SIGKILL"

/**
 * A started run as the life cycle sees it: the queue its events arrive
 * on, and a way to signal its group that is true when the signal was sent
 * (C14: through the guard, and only while the holder has not exited).
 */
export interface GroupHandle {
  /** The run's events, in order of arrival. */
  readonly events: Queue.Queue<RunEvent>
  /** Sends `signal` to the group; true when it was delivered. */
  readonly signal: (signal: GroupSignal) => Effect.Effect<boolean>
}

/**
 * When the run started, in {@link monotonicMillis}, its time limit and its two
 * graces, in seconds (ruling 6).
 */
export interface RunTiming {
  readonly startedAt: number
  readonly timeLimitSeconds: number
  readonly graceAfterExitSeconds: number
  readonly graceAtEndSeconds: number
}

/**
 * The lines `chunk` completes after what was pending; the unfinished rest stays
 * pending.
 */
export const completeLines = (
  pending: MutableRef.MutableRef<string>,
  chunk: string,
): ReadonlyArray<string> => {
  const parts = Str.split(`${MutableRef.get(pending)}${chunk}`, "\n")
  MutableRef.set(pending, Arr.lastNonEmpty(parts))
  return Arr.initNonEmpty(parts)
}

/**
 * The holder report one line of fd 3 holds, if it decodes as one; any
 * other line is ignored (ruling 5).
 */
export const reportIn = (line: string): Result.Result<HolderReport, unknown> =>
  Schema.decodeUnknownResult(HolderReportJson)(line)
