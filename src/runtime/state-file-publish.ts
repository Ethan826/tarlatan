// The atomic publish of a state file: write a temporary file, flush it,
// rename it over the final path and flush the directory, then hash. The
// shared and the private (mode 0600) temporary files differ only in how
// they are opened. Both flushes go through the injected `Flush`
// (full-flush.ts; dogfood-38 ruling 2). state-files.ts builds the
// capability on it.
import { Effect, Schema } from "effect"
import { createHash } from "node:crypto"
import {
  closeSync,
  constants,
  fchmodSync,
  openSync,
  renameSync,
  rmSync,
  writeSync,
} from "node:fs"
import { dirname } from "node:path"
import { Sha256 } from "../domain/session.ts"
import type { Flush } from "./full-flush.ts"
import { attempt, StateFileFailed } from "./state-file-failure.ts"

/**
 * How a publish opens its temporary file: `open` creates or truncates it
 * and returns the descriptor, and `prepare` runs on that descriptor before
 * the first byte is written.
 */
export interface TemporaryFile {
  /** Creates or truncates the temporary file and returns its descriptor. */
  readonly open: (temporary: string) => number
  /** Runs on the descriptor before the first byte is written. */
  readonly prepare: (descriptor: number) => void
}

/** The calls a directory flush makes, each throwing on failure. */
export interface DirectoryCalls {
  /** Opens `path` for reading and returns the descriptor. */
  readonly open: (path: string) => number
  /** Flushes the descriptor's directory entries to storage. */
  readonly fsync: (descriptor: number) => void
  /** Closes the descriptor. */
  readonly close: (descriptor: number) => void
}

/** A temporary file with the default mode, which the umask decides. */
export const sharedTemporary: TemporaryFile = {
  open: (temporary) => openSync(temporary, "w"),
  prepare: () => undefined,
}

/**
 * A temporary file at mode 0600: a stale one is removed, never reused,
 * and a new one is created exclusively at that mode; the mode is also set
 * on the descriptor, so a umask cannot leave it narrower than 0600.
 */
export const privateTemporary: TemporaryFile = {
  open: (temporary) => {
    rmSync(temporary, { recursive: false, force: true })
    return openSync(temporary, exclusiveCreate(), privateFileMode)
  },
  prepare: (descriptor) => {
    fchmodSync(descriptor, privateFileMode)
  },
}

/** The suffix of the temporary file a publish writes before renaming it. */
export const temporarySuffix = ".tmp"

/**
 * The mode of a privately published file: read and write for its owner only.
 */
export const privateFileMode = 0o600

/**
 * Writes through a temporary file opened as `file` says, flushes it with
 * `flush`, renames, then flushes the directory with `flush`, then hashes.
 */
export const publishWith =
  (flush: Flush, file: TemporaryFile) =>
  (path: string, bytes: Uint8Array): Effect.Effect<Sha256, StateFileFailed> =>
    Effect.gen(function* () {
      const temporary = temporaryPathOf(path)
      const directory = dirname(path)
      yield* writeFlushed(flush, file)(path, temporary, bytes)
      yield* attempt(path, () => {
        renameSync(temporary, path)
      })
      yield* flushDirectoryWith(localDirectory(flush, directory))(
        path,
        directory,
      )
      return yield* digestOf(path, bytes)
    })

/** The temporary path a publish of `path` writes: `<path>.tmp`. */
export const temporaryPathOf = (path: string): string =>
  `${path}${temporarySuffix}`

/** The SHA-256 of `bytes` as lower-case hexadecimal. */
export const sha256Of = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex")

/**
 * Flushes `directory`'s entries, so a rename inside it is stored; a
 * failure is reported for the published `path`. The descriptor is closed
 * in a finalizer on every path (review item M03); a failed close is
 * logged and ignored, so a failed fsync stays the failure reported.
 */
export const flushDirectoryWith =
  (calls: DirectoryCalls) =>
  (path: string, directory: string): Effect.Effect<void, StateFileFailed> =>
    Effect.acquireUseRelease(
      attempt(path, () => calls.open(directory)),
      (descriptor) =>
        attempt(path, () => {
          calls.fsync(descriptor)
        }),
      (descriptor) =>
        Effect.ignore(
          attempt(path, () => {
            calls.close(descriptor)
          }),
          { log: true },
        ),
    )

/**
 * The directory calls over the local file system, `directory`'s
 * descriptor flushed with `flush`.
 */
const localDirectory = (flush: Flush, directory: string): DirectoryCalls => ({
  open: (path) => openSync(path, "r"),
  fsync: (descriptor) => {
    flush(descriptor, directory)
  },
  close: closeSync,
})

/**
 * The bytes' SHA-256 as Domain's {@link Sha256}. The decode cannot fail
 * for a hex digest; if it did, the failure is reported for `path`.
 */
const digestOf = (path: string, bytes: Uint8Array) =>
  Effect.mapError(
    decodeSha256(sha256Of(bytes)),
    (issue) => new StateFileFailed({ path, reason: issue.message }),
  )

const decodeSha256 = Schema.decodeUnknownEffect(Sha256)

/**
 * The open(2) flags of a private temporary file: write only, created by
 * this open, and failing when anything, a link included, is at the path.
 */
const exclusiveCreate = (): number =>
  constants.O_WRONLY |
  constants.O_CREAT |
  constants.O_EXCL |
  constants.O_NOFOLLOW

/**
 * Writes `bytes` to `temporary`, opened and prepared as `file` says, and
 * flushes them to storage with `flush`. The descriptor is closed on every
 * path; a failure to close after the flush is logged and ignored, since
 * the data is already stored.
 */
const writeFlushed =
  (flush: Flush, file: TemporaryFile) =>
  (path: string, temporary: string, bytes: Uint8Array) =>
    Effect.acquireUseRelease(
      attempt(path, () => file.open(temporary)),
      (descriptor) =>
        attempt(path, () => {
          file.prepare(descriptor)
          writeAll(descriptor, bytes, 0)
          flush(descriptor, temporary)
        }),
      (descriptor) =>
        Effect.ignore(
          attempt(path, () => {
            closeSync(descriptor)
          }),
          { log: true },
        ),
    )

/**
 * Writes `bytes` from `offset` to the end, repeating while `writeSync`
 * writes fewer than asked, and returns the number of bytes in the file.
 * A self tail call, which Bun runs without growing the stack.
 */
const writeAll = (
  descriptor: number,
  bytes: Uint8Array,
  offset: number,
): number =>
  offset >= bytes.byteLength
    ? offset
    : writeAll(
        descriptor,
        bytes,
        offset +
          writeSync(descriptor, bytes, offset, bytes.byteLength - offset),
      )
