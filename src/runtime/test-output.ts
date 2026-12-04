// The output of a `tl-test` run (design, "The runner, `tl-test`", steps 3
// and 6; A9, F3; dogfood-10 ruling 12 and the coordinator's ruling R1):
// the run's own directory, the output file the command writes to, its
// tail read back through the descriptor already held, and stdout as a
// sink the printed text is written to, piece by piece, within one
// deadline (the owner's ruling R4(b)). Split from test-paths.ts and
// test-group.ts (review finding F11).
import {
  Array as Arr,
  Data,
  Duration,
  Effect,
  Option,
  Predicate,
  Result,
  String,
} from "effect"
import {
  closeSync,
  constants,
  fstatSync,
  mkdtempSync,
  openSync,
  readSync,
  writeSync,
} from "node:fs"
import { Socket } from "node:net"
import { TextDecoder, TextEncoder } from "node:util"
import { TestDidNotStart, testLimits } from "../domain/test-runs.ts"

/** The name of the output file inside the run's directory. */
export const outputFileName = "output"

/** The output file's permission bits: the owner's read and write only (ruling 12). */
const outputFileMode = 0o600

/** The prefix of the run's directory's unique name inside the launch's temporary directory. */
const runDirectoryPrefix = "tl-test-run-"

/** The reason recorded when a thrown value carries no message. */
const unknownReason = "unknown error"

/** The descriptor `tl-test` prints to. */
const standardOutput = 1

/** A write's temporary errors (a full nonblocking descriptor, a signal), tried again after a pause; others are permanent. */
const temporaryWriteErrors: ReadonlyArray<string> = [
  "EAGAIN",
  "EWOULDBLOCK",
  "EINTR",
]

/** The pause before a refused write is tried again, in milliseconds; the print's deadline bounds the wait (R4(b)). */
const busyPauseMillis = 10

/**
 * The output's decoder: lenient, so bytes that are not UTF-8, or a
 * character cut by the 16 KiB limit, print as U+FFFD (ruling 12).
 */
const lenientDecoder = new TextDecoder("utf-8", {
  fatal: false,
  ignoreBOM: true,
})

/** Encodes the printed text as UTF-8. */
const encoder = new TextEncoder()

/**
 * Makes the run's own directory inside the launch's temporary directory
 * `tmpDir`: a fresh, unique name, mode 0700 (ruling 12). `TMPDIR` names it.
 */
export const makeRunDirectory = (
  tmpDir: string,
): Effect.Effect<string, TestDidNotStart> =>
  Effect.try({
    try: () => mkdtempSync(`${tmpDir}/${runDirectoryPrefix}`),
    catch: (cause) =>
      new TestDidNotStart({
        reason: `the run's directory cannot be made (${reasonOf(cause)})`,
      }),
  })

/**
 * Opens the output file at `path` for the command's stdout and stderr
 * (A9, ruling 12): created with O_CREAT, O_EXCL and O_NOFOLLOW, mode
 * 0600, so a link, a FIFO or anything else already at `path` fails with
 * {@link TestDidNotStart} and nothing is followed, opened or truncated.
 * It is opened O_RDWR, not O_WRONLY, by the coordinator's ruling R1 on
 * ruling 12, so the tail can be read back through the same descriptor.
 * Tests call it on a path they choose.
 */
export const openOutputFile = (
  path: string,
): Effect.Effect<number, TestDidNotStart> =>
  Effect.try({
    try: () => openSync(path, outputFlags(), outputFileMode),
    catch: (cause) =>
      new TestDidNotStart({
        reason: `the output file cannot be created (${reasonOf(cause)})`,
      }),
  })

/**
 * The output's last bytes, at most `testLimits.tailBytes`, read through
 * the descriptor `tl-test` holds and decoded leniently (A9, ruling 12).
 * The path is never opened again. A read that fails gives a line saying
 * so instead of the output.
 */
export const readOutputTail = (descriptor: number): Effect.Effect<string> =>
  Effect.orElseSucceed(
    Effect.try({
      try: () => tailOf(descriptor),
      catch: (cause) => cause,
    }),
    () => "tl-test could not read the output file",
  )

/** Closes a descriptor `tl-test` opened; a failure to close is ignored. */
export const closeDescriptor = (descriptor: number): Effect.Effect<void> =>
  Effect.ignore(
    Effect.try({
      try: () => {
        closeSync(descriptor)
      },
      catch: (cause) => cause,
    }),
  )

/** Stdout could not take the printed text: a write failed for `reason`, other than a full pipe. */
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

/**
 * A {@link TextSink} over any {@link BytesWrite}: each piece written with
 * {@link writeThrough}, pausing while the write cannot take bytes yet.
 * Tests pass a write that refuses for a while, as a full pipe does.
 */
export const descriptorSink =
  (write: BytesWrite): TextSink =>
  (text) =>
    writeThrough(write, text)

/**
 * One write of the rest of `bytes` from `offset`: how many bytes it took,
 * or the error `writeSync` threw, whose `code` says whether it is
 * temporary.
 */
export type BytesWrite = (
  bytes: Uint8Array,
  offset: number,
) => Result.Result<number, unknown>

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
 * refuses for a while, or for good.
 */
export const writeThrough = (
  write: BytesWrite,
  text: string,
): Effect.Effect<void, StandardOutputFailed> =>
  writeFrom(write, encoder.encode(text), 0)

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

/** The effect of a socket write's callback argument: done without an error, failed with one. */
const writeResult = (
  error: { readonly message: string } | null | undefined,
): Effect.Effect<void, StandardOutputFailed> =>
  Option.match(Option.fromNullishOr(error), {
    onNone: () => Effect.void,
    onSome: (failed) =>
      Effect.fail(new StandardOutputFailed({ reason: failed.message })),
  })

/** An error on stdout's socket is also given to the pending write's callback, which fails the print. */
const ignoreSocketError = (): void => undefined

/**
 * The open(2) flags of the output file: create it, refusing anything
 * there and any link, for reading and writing (ruling R1).
 */
const outputFlags = (): number =>
  constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW | constants.O_RDWR

/** Reads and decodes the output's last bytes through `descriptor`; throws when it cannot. */
const tailOf = (descriptor: number): string => {
  const size = fstatSync(descriptor).size
  const length = Math.min(size, testLimits.tailBytes)
  const bytes = new Uint8Array(length)
  readFrom(descriptor, bytes, 0, size - length)
  return lenientDecoder.decode(bytes)
}

/**
 * Fills `bytes` from `offset` with the file's bytes from `position`,
 * repeating while a read returns fewer than asked and stopping at the
 * end of the file. A self tail call.
 */
const readFrom = (
  descriptor: number,
  bytes: Uint8Array,
  offset: number,
  position: number,
): number => {
  const read =
    offset >= bytes.byteLength
      ? 0
      : readSync(descriptor, bytes, offset, bytes.byteLength - offset, position)
  return read === 0
    ? offset
    : readFrom(descriptor, bytes, offset + read, position + read)
}

/** Writes `bytes` from `offset` through `write`, pausing while it cannot take them, until all are written. */
const writeFrom = (
  write: BytesWrite,
  bytes: Uint8Array,
  offset: number,
): Effect.Effect<void, StandardOutputFailed> =>
  offset >= bytes.byteLength
    ? Effect.void
    : Effect.flatMap(writeOnce(write, bytes, offset), (written) =>
        written === 0
          ? Effect.andThen(
              Effect.sleep(Duration.millis(busyPauseMillis)),
              writeFrom(write, bytes, offset),
            )
          : writeFrom(write, bytes, offset + written),
      )

/** One write of the rest of `bytes`: how many were written, 0 when the write cannot take any yet. */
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

/** Whether a write's error is one stdout recovers from: a full pipe or an interruption. */
const isTemporary = (cause: unknown): boolean =>
  Predicate.hasProperty(cause, "code") &&
  Predicate.isString(cause.code) &&
  Arr.contains(temporaryWriteErrors, cause.code)

/** A thrown value's message. */
const reasonOf = (cause: unknown): string =>
  Predicate.hasProperty(cause, "message") && Predicate.isString(cause.message)
    ? cause.message
    : unknownReason
