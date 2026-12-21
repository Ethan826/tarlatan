// `tl-test`'s stdout as a sink the printed text is written to, piece by
// piece, within one deadline (the owner's ruling R4(b)): a socket for a
// pipe, `writeSync` for anything else, and a write that waits while the
// descriptor is full. test-output.ts holds the run's directory and output
// file, which this was split from (review finding F11).
// stdout-write-errors.ts says which write errors are temporary.
import {
  Boolean,
  Data,
  Duration,
  Effect,
  Option,
  Ref,
  Result,
  String,
} from "effect"
import { constVoid } from "effect/Function"
import { writeSync } from "node:fs"
import { Socket } from "node:net"
import { TextEncoder } from "node:util"
import { isTemporary } from "./stdout-write-errors.ts"
import { reasonOf } from "./thrown-reason.ts"

/**
 * Stdout could not take the printed text: a write failed for `reason`, other
 * than a full pipe.
 */
export class StandardOutputFailed extends Data.TaggedError(
  "StandardOutputFailed",
)<{ readonly reason: string }> {}

/**
 * Where `tl-test`'s printed text goes, one piece at a time: the effect
 * succeeds once stdout took every byte of `text`, and fails with
 * {@link StandardOutputFailed} when it never will. It never blocks the
 * thread, so the caller's deadline can end a wait on a stdout that stays
 * full (the owner's ruling R4(b); correction 3, F1).
 */
export type TextSink = (
  text: string,
) => Effect.Effect<void, StandardOutputFailed>

/**
 * One write of the rest of `bytes` from `offset`: how many bytes it took,
 * or the error `writeSync` threw, whose `code` says whether it is
 * temporary.
 */
export type BytesWrite = (
  bytes: Uint8Array,
  offset: number,
) => Result.Result<number, unknown>

/**
 * The longest `tl-test` waits for stdout to take the whole print, tail and
 * result line together, in seconds (the owner's ruling R4(b)); then it
 * exits 74, the result not delivered.
 */
export const printDeadlineSeconds = 30

/**
 * Stdout as a {@link TextSink} (ruling 12, R4). A pipe or a socket is
 * wrapped in Node's `net.Socket`, as Node wraps its own `process.stdout`,
 * which puts the descriptor in nonblocking mode and writes from the event
 * loop, so a reader that never drains holds no thread and the deadline
 * can pass. Anything else Node will not wrap, a regular file or a
 * terminal, is written with `writeSync` through {@link descriptorSink};
 * a file takes its bytes at once.
 */
export const standardOutputSink: Effect.Effect<TextSink> = Effect.sync(() =>
  Result.match(
    Result.try(
      () => new Socket({ fd: standardOutput, readable: false, writable: true }),
    ),
    {
      onSuccess: socketSink,
      onFailure: () => descriptorSink(descriptorWrite(standardOutput)),
    },
  ),
)

/** The descriptor `tl-test` prints to. */
const standardOutput = 1

/**
 * The pause before a refused write is tried again, in milliseconds; the print's
 * deadline bounds the wait (R4(b)).
 */
const busyPauseMillis = 10

/** Encodes the printed text as UTF-8. */
const encoder = new TextEncoder()

/**
 * A {@link TextSink} over any {@link BytesWrite}: each piece written with
 * {@link writeThrough}, pausing while the write cannot take bytes yet.
 * Tests pass a write that refuses for a while, as a full pipe does.
 */
export const descriptorSink =
  (write: BytesWrite): TextSink =>
  (text) =>
    writeThrough(write, text)

/** `writeSync` to the open `descriptor`, as a {@link BytesWrite}. */
export const descriptorWrite =
  (descriptor: number): BytesWrite =>
  (bytes, offset) =>
    Result.try(() =>
      writeSync(descriptor, bytes, offset, bytes.byteLength - offset),
    )

/**
 * Writes every byte of `text` through `write` (ruling 12; review finding
 * F4 of correction 2). A write that cannot take bytes yet, as on a full
 * nonblocking descriptor, is tried again after a pause, with no bound of
 * its own: the caller's deadline ends the wait (R4(b)). Any other failure
 * fails with {@link StandardOutputFailed}, so the entry never reports an
 * outcome whose result line it dropped. The seam tests pass a write that
 * refuses for a while, or for good. The first write happens during
 * construction, with subsequent writes advancing the offset during
 * execution.
 */
export const writeThrough = (
  write: BytesWrite,
  text: string,
): Effect.Effect<void, StandardOutputFailed> => {
  const bytes = encoder.encode(text)
  const first = pendingAt(write, bytes, 0)
  return Effect.gen(function* () {
    const current = yield* Ref.make(first)
    yield* Effect.whileLoop({
      while: () => !Ref.getUnsafe(current).done,
      body: () => writeStep(write, bytes, current),
      step: constVoid,
    })
  })
}

/**
 * A {@link TextSink} over a socket on stdout: each piece is done when
 * Node's write callback reports it flushed to the descriptor, and failed
 * when it reports an error, such as EPIPE once the reader is gone. The
 * socket's error event is heard, so it never throws; an empty piece is
 * not written.
 */
const socketSink = (socket: Socket): TextSink => {
  socket.on("error", ignoreSocketError)
  return (text) =>
    String.isEmpty(text) ? Effect.void : socketWrite(socket, text)
}

/** One write of `text` to `socket`, done or failed when Node calls back. */
const socketWrite = (
  socket: Socket,
  text: string,
): Effect.Effect<void, StandardOutputFailed> =>
  Effect.callback(
    (resume: (written: Effect.Effect<void, StandardOutputFailed>) => void) => {
      socket.write(text, (error) => {
        resume(writeResult(error))
      })
    },
  )

/**
 * The effect of a socket write's callback argument: done without an error,
 * failed with one.
 */
const writeResult = (
  error: { readonly message: string } | null | undefined,
): Effect.Effect<void, StandardOutputFailed> =>
  Option.match(Option.fromNullishOr(error), {
    onNone: () => Effect.void,
    onSome: (failed) =>
      Effect.fail(new StandardOutputFailed({ reason: failed.message })),
  })

/**
 * An error on stdout's socket is also given to the pending write's callback,
 * which fails the print.
 */
const ignoreSocketError = (): void => undefined

/** The eager write's result, or completion when the buffer was exhausted. */
interface PendingWrite {
  readonly offset: number
  readonly done: boolean
  readonly result: Effect.Effect<number, StandardOutputFailed>
}

/** Makes the next write eagerly, unless the buffer is exhausted. */
const pendingAt = (
  write: BytesWrite,
  bytes: Uint8Array,
  offset: number,
): PendingWrite => {
  const done = offset >= bytes.byteLength
  const result = Boolean.match(done, {
    onTrue: () => Effect.succeed(0),
    onFalse: () => writeOnce(write, bytes, offset),
  })
  return { offset, done, result }
}

/** Advances one write, preparing a retry before the busy pause as before. */
const writeStep = (
  write: BytesWrite,
  bytes: Uint8Array,
  current: Ref.Ref<PendingWrite>,
) =>
  Effect.gen(function* () {
    const { offset, result } = yield* Ref.get(current)
    const written = yield* result
    yield* Ref.set(current, pendingAt(write, bytes, offset + written))
    yield* Effect.when(
      Effect.sleep(Duration.millis(busyPauseMillis)),
      Effect.succeed(written === 0),
    )
  })

/**
 * One write of the rest of `bytes`: how many were written, 0 when the write
 * cannot take any yet.
 */
const writeOnce = (
  write: BytesWrite,
  bytes: Uint8Array,
  offset: number,
): Effect.Effect<number, StandardOutputFailed> =>
  Result.match(write(bytes, offset), {
    onSuccess: (written) => Effect.succeed(written),
    onFailure: (cause) =>
      isTemporary(cause)
        ? Effect.succeed(0)
        : Effect.fail(new StandardOutputFailed({ reason: reasonOf(cause) })),
  })
