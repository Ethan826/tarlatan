// The output of a `tl-test` run (design, "The runner, `tl-test`", steps 3
// and 6; A9, F3; dogfood-10 ruling 12 and the coordinator's ruling R1):
// the run's own directory, the output file the command writes to, its
// tail read back through the descriptor already held, and stdout as a
// sink the printed text is written to, piece by piece, within one
// deadline (the owner's ruling R4(b)). Split from test-paths.ts and
// test-group.ts (review finding F11).
import { Effect, Predicate } from "effect"
import {
  closeSync,
  constants,
  fstatSync,
  mkdtempSync,
  openSync,
  readSync,
} from "node:fs"
import { TextDecoder } from "node:util"
import { TestDidNotStart, testLimits } from "../domain/test-runs.ts"

export {
  type BytesWrite,
  type TextSink,
  StandardOutputFailed,
  descriptorSink,
  descriptorWrite,
  printDeadlineSeconds,
  standardOutputSink,
  writeThrough,
} from "./test-stdout.ts"

/** The reason recorded when a thrown value carries no message. */
const unknownReason = "unknown error"

/** The name of the output file inside the run's directory. */
export const outputFileName = "output"

/**
 * The output file's permission bits: the owner's read and write only (ruling
 * 12).
 */
const outputFileMode = 0o600

/**
 * The prefix of the run's directory's unique name inside the launch's temporary
 * directory.
 */
const runDirectoryPrefix = "tl-test-run-"

/**
 * The output's decoder: lenient, so bytes that are not UTF-8, or a
 * character cut by the 16 KiB limit, print as U+FFFD (ruling 12).
 */
const lenientDecoder = new TextDecoder("utf-8", {
  fatal: false,
  ignoreBOM: true,
})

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

/**
 * The open(2) flags of the output file: create it, refusing anything
 * there and any link, for reading and writing (ruling R1).
 */
const outputFlags = (): number =>
  constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW | constants.O_RDWR

/**
 * Reads and decodes the output's last bytes through `descriptor`; throws when
 * it cannot.
 */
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

/** A thrown value's message. */
const reasonOf = (cause: unknown): string =>
  Predicate.hasProperty(cause, "message") && Predicate.isString(cause.message)
    ? cause.message
    : unknownReason
