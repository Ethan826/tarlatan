// Reading a short-lived child to its end (dogfood-15, owner rulings 1 and
// 3). git, `ps` and the version read use this shared reader: each starts
// its child with `spawn` in its own module, one of the seven the process
// gate lets start a process, and hands it here before any output can
// arrive. Both pipes are read to
// their end with `data` handlers, whatever arrives: nothing closes or
// pauses a pipe early, since closing would SIGPIPE the child and pausing
// would leave it blocked on a full pipe. A byte bound only limits what is
// kept; it never ends the child. The run resolves once, on `close` with
// the code or signal the child reports, or on `error` when it could not
// start (Bun may emit `close` after `error`; the later event is ignored).
// Nothing here sends a signal. This module imports no process module: the
// child is typed by the members read here.
import {
  Bytes,
  Data,
  Effect,
  MutableList,
  MutableRef,
  Option,
  Predicate,
  Result,
} from "effect"
import { TextDecoder } from "node:util"

/** A child's piped stdout or stderr, as far as this module reads it. */
export interface ChildPipe {
  /** Calls `listener` with each chunk of bytes as it arrives, in order. */
  on(event: "data", listener: (chunk: Uint8Array) => void): unknown
}

/**
 * A started child, as far as this module reads it: its two pipes, the
 * `error` emitted when it could not start and the `close` emitted after it
 * ended and both pipes closed. `spawn`'s child has these members.
 */
export interface DrainableChild {
  readonly stdout: ChildPipe
  readonly stderr: ChildPipe
  /** Emitted when the child could not be started. */
  on(
    event: "error",
    listener: (error: { readonly message: string }) => void,
  ): unknown
  /** Emitted after the child ended and both pipes closed: the exit code, or null and the signal's name. */
  on(
    event: "close",
    listener: (code: number | null, signal: string | null) => void,
  ): unknown
}

/** The child could not be started, such as ENOENT for the program or the directory. */
export class ChildNotStarted extends Data.TaggedError("ChildNotStarted")<{
  readonly reason: string
}> {}

/** What one pipe delivered: the bytes kept, in order, and how many arrived in all. */
export interface PipeOutput {
  /** At most the bound's bytes, in arrival order; every byte without a bound. */
  readonly kept: Uint8Array
  /** Every byte that arrived, kept or not. */
  readonly received: number
}

/**
 * A child that ran to its end: its exit code or the signal that ended it,
 * as `close` reported them, and what each pipe delivered. A signal here
 * came from another process, since tarlatan sends none.
 */
export interface DrainedChild {
  readonly code: Option.Option<number>
  readonly signal: Option.Option<string>
  readonly stdout: PipeOutput
  readonly stderr: PipeOutput
}

/**
 * How many bytes of each pipe to keep: none keeps every byte (git, whose
 * output is all needed); some keeps the first N of each (`ps` and the
 * version read, a memory bound).
 */
export type KeptBytes = Option.Option<number>

/** How a drained run resumes: with the finished child, or with the start failure. */
type DrainOutcome = Effect.Effect<DrainedChild, ChildNotStarted>

/** One pipe's chunks so far and its byte counts. */
interface PipeSink {
  readonly chunks: MutableList.MutableList<Uint8Array>
  readonly kept: MutableRef.MutableRef<number>
  readonly received: MutableRef.MutableRef<number>
}

/** The pipes of every short-lived child: no input, piped stdout and stderr. */
export const drainedStdio = ["ignore", "pipe", "pipe"] as const

/** The ending when `close` reports neither an exit code nor a signal, which Bun 1.3.6 does not do. */
const noEnding = "reported neither an exit code nor a signal"

/** The reason recorded when a thrown value carries no message. */
const unknownReason = "unknown error"

/**
 * The WHATWG decoder without `fatal`, which replaces bytes that are not
 * UTF-8 with U+FFFD, as `execFile`'s "utf8" encoding did, and with
 * `ignoreBOM`, which keeps a leading byte order mark.
 */
const lenientDecoder = new TextDecoder("utf-8", {
  fatal: false,
  ignoreBOM: true,
})

/**
 * Starts the child `start` returns, attaching every handler in the same
 * turn, before any output can arrive, and reads both pipes to their end.
 * Succeeds with {@link DrainedChild} on `close`; fails with
 * {@link ChildNotStarted} on `error`, or when `start` throws. Resolves
 * once: whichever of `error` and `close` comes first decides.
 */
export const drainChild = (start: () => DrainableChild, keep: KeptBytes) =>
  Effect.callback<DrainedChild, ChildNotStarted>((resume) => {
    const once = resumeOnce(resume)
    Result.match(Result.try({ try: start, catch: notStarted }), {
      onFailure: (failure) => {
        once(Effect.fail(failure))
      },
      onSuccess: (child) => {
        drainInto(child, keep, once)
      },
    })
  })

/**
 * How the child ended, as a phrase that follows the program's name:
 * "exited with code 5" or "was ended by SIGTERM".
 */
export const endingOf = (child: DrainedChild) =>
  Option.match(child.signal, {
    onSome: (signal) => `was ended by ${signal}`,
    onNone: () =>
      Option.match(child.code, {
        onSome: (code) => `exited with code ${String(code)}`,
        onNone: () => noEnding,
      }),
  })

/** Whether more of either pipe arrived than was kept. */
export const overflowed = (child: DrainedChild) =>
  child.stdout.received > child.stdout.kept.byteLength ||
  child.stderr.received > child.stderr.kept.byteLength

/**
 * The text of bytes read as UTF-8 in one piece, never chunk by chunk, so
 * a character split across chunks decodes whole. Invalid bytes become
 * U+FFFD; a leading byte order mark is kept.
 */
export const lenientUtf8 = (bytes: Uint8Array) => lenientDecoder.decode(bytes)

/** A pipe sink with nothing received. */
const pipeSink = (): PipeSink => ({
  chunks: MutableList.make(),
  kept: MutableRef.make(0),
  received: MutableRef.make(0),
})

/**
 * The first `room` bytes of a chunk. The whole chunk when it fits, else a
 * copy in a fresh `Uint8Array`: a `subarray`, or `slice` on the `Buffer`
 * chunks `spawn` emits (a view there, not a copy), would share the
 * chunk's whole allocation, so a small bound could hold a far larger
 * chunk until `close`.
 */
const keptPart = (chunk: Uint8Array, room: number) =>
  chunk.byteLength <= room
    ? chunk
    : new Uint8Array(chunk.subarray(0, Math.max(room, 0)))

/** The `data` handler of one pipe: counts every chunk and keeps what the bound allows. */
const collect = (sink: PipeSink, keep: KeptBytes) => (chunk: Uint8Array) => {
  MutableRef.update(sink.received, (count) => count + chunk.byteLength)
  const part = Option.match(keep, {
    onNone: () => chunk,
    onSome: (bound) => keptPart(chunk, bound - MutableRef.get(sink.kept)),
  })
  if (part.byteLength === 0) return
  MutableList.append(sink.chunks, part)
  MutableRef.update(sink.kept, (count) => count + part.byteLength)
}

/** A pipe's output: its kept chunks joined once, and its byte count. */
const outputOf = (sink: PipeSink): PipeOutput => ({
  kept: Bytes.concat(MutableList.toArray(sink.chunks)),
  received: MutableRef.get(sink.received),
})

/** A resume that passes on only the first outcome it is given; `error` and `close` may both fire. */
const resumeOnce = (resume: (outcome: DrainOutcome) => void) => {
  const settled = MutableRef.make(false)
  return (outcome: DrainOutcome) => {
    if (MutableRef.get(settled)) return
    MutableRef.set(settled, true)
    resume(outcome)
  }
}

/** Attaches the pipe readers and the `error` and `close` handlers to a just-started child. */
const drainInto = (
  child: DrainableChild,
  keep: KeptBytes,
  once: (outcome: DrainOutcome) => void,
) => {
  const stdout = pipeSink()
  const stderr = pipeSink()
  child.stdout.on("data", collect(stdout, keep))
  child.stderr.on("data", collect(stderr, keep))
  child.on("error", (error) => {
    once(Effect.fail(new ChildNotStarted({ reason: error.message })))
  })
  child.on("close", (code, signal) => {
    once(Effect.succeed(drained(code, signal, stdout, stderr)))
  })
}

/** The start failure for a `start` that threw, with the thrown value's message. */
const notStarted = (cause: unknown) =>
  new ChildNotStarted({
    reason:
      Predicate.hasProperty(cause, "message") &&
      Predicate.isString(cause.message)
        ? cause.message
        : unknownReason,
  })

/** The finished child as `close` reported it. */
const drained = (
  code: number | null,
  signal: string | null,
  stdout: PipeSink,
  stderr: PipeSink,
): DrainedChild => ({
  code: Option.fromNullishOr(code),
  signal: Option.fromNullishOr(signal),
  stdout: outputOf(stdout),
  stderr: outputOf(stderr),
})
