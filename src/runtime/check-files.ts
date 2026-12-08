// The files of a `tl check` (shared session record design, section 4;
// dogfood-26 rulings 4 and 6): its directories in the state directory,
// each made at mode 0700, an entry's output file, opened as `tl-test`
// opens its own (test-output.ts), the bytes it holds from a position on,
// read through the descriptor the check holds for `--follow`, and whether
// anything is at a path. No process is started here.
import { Effect, Schema } from "effect"
import { fstatSync, mkdirSync, readSync } from "node:fs"
import type { TestDidNotStart } from "../domain/test-runs.ts"
import { entryPresent } from "./launch-entry-identity.ts"
import { closeDescriptor, openOutputFile } from "./test-output.ts"
import { reasonOf } from "./thrown-reason.ts"

/**
 * The check's own files: its directories made at mode 0700, an entry's
 * output file opened exclusively at 0600 (refused as `TestDidNotStart`),
 * the bytes an open output holds from a position on, its descriptor
 * closed, and whether anything is at a path. Program receives
 * {@link checkFiles}; a test may inject others.
 */
export interface CheckFiles {
  /** Makes one directory at mode 0700, refusing anything already there. */
  readonly makeDirectory: (path: string) => Effect.Effect<void, CheckFileFailed>
  /** Opens an entry's output file exclusively at 0600; its descriptor. */
  readonly openOutput: (path: string) => Effect.Effect<number, TestDidNotStart>
  /** The bytes the file open at `descriptor` holds from `position` on. */
  readonly readFrom: (
    descriptor: number,
    position: number,
  ) => Effect.Effect<Uint8Array>
  /** Closes a descriptor; a failure to close is ignored. */
  readonly close: (descriptor: number) => Effect.Effect<void>
  /** Whether anything is at `path`. */
  readonly present: (path: string) => Effect.Effect<boolean>
}

/** A file system step of a check that failed at `path`, for `reason`. */
export class CheckFileFailed extends Schema.TaggedError<CheckFileFailed>()(
  "CheckFileFailed",
  { path: Schema.String, reason: Schema.String },
) {}

/** A check's directories' permission bits: the owner's alone. */
const directoryMode = 0o700

/**
 * Makes the directory at `path`, mode 0700; fails with
 * {@link CheckFileFailed} when anything is already there or it cannot be
 * made.
 */
export const makeCheckDirectory = (
  path: string,
): Effect.Effect<void, CheckFileFailed> =>
  Effect.try({
    try: () => {
      mkdirSync(path, directoryMode)
    },
    catch: (cause) => new CheckFileFailed({ path, reason: reasonOf(cause) }),
  })

/**
 * The bytes the file open at `descriptor` holds from `position` to its
 * size now, read through that descriptor; empty when it holds no more or
 * cannot be read, so a follower simply sees nothing new.
 */
export const bytesFrom = (
  descriptor: number,
  position: number,
): Effect.Effect<Uint8Array> =>
  Effect.orElseSucceed(
    Effect.try({
      try: () => newBytes(descriptor, position),
      catch: (cause) => cause,
    }),
    () => new Uint8Array(),
  )

/** The production check files over the local file system. */
export const checkFiles: CheckFiles = {
  makeDirectory: makeCheckDirectory,
  openOutput: openOutputFile,
  readFrom: bytesFrom,
  close: closeDescriptor,
  present: entryPresent,
}

/** Reads the bytes from `position` to the file's size; throws on failure. */
const newBytes = (descriptor: number, position: number): Uint8Array => {
  const size = fstatSync(descriptor).size
  const bytes = new Uint8Array(Math.max(0, size - position))
  return bytes.subarray(0, filled(descriptor, bytes, 0, position))
}

/**
 * Fills `bytes` from `offset` with the file's bytes from `position`,
 * repeating while a read returns fewer than asked and stopping at the end
 * of the file; returns how many were filled. A self tail call.
 */
const filled = (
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
    : filled(descriptor, bytes, offset + read, position + read)
}
