// State files (plan "Injected capabilities"): the raw output, handoff and
// other files that events refer to by path and SHA-256. Publishing writes
// `<path>.tmp`, flushes it to storage, renames it over `path` and flushes
// the directory, so the final name holds either the earlier file or the
// complete new one, never a partial write (rename(2) replaces in one
// step within a file system). A stale `<path>.tmp` from an interrupted
// publish is overwritten. The hash is of the bytes given, which are the
// bytes written. `publishPrivate` publishes the same way, but the file is
// one only its owner may read or write (mode 0600) from before its first
// byte is written, for a copy of what the reviewer saw (dogfood-9 review
// D9-REVIEW-11): the state directory may be 0755, and the default mode
// under umask 022 would let any local user read the copy. Its temporary
// file is always a new one, created exclusively at 0600 after a stale
// one is removed, never a stale one truncated (review D9-REVIEW-16): a
// reader that opened a stale 0644 file keeps that file, which never
// receives the new bytes.
import { Effect, Option, Predicate, Schema } from "effect"
import { createHash } from "node:crypto"
import {
  closeSync,
  constants,
  fchmodSync,
  fsyncSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeSync,
} from "node:fs"
import { dirname } from "node:path"
import { Sha256 } from "../domain/session.ts"

/** A state file could not be written, flushed, renamed or read. */
export class StateFileFailed extends Schema.TaggedError<StateFileFailed>()(
  "StateFileFailed",
  {
    /** The final path being published or read. */
    path: Schema.String,
    reason: Schema.String,
  },
) {}

/**
 * Reads and publishes state files. Program receives {@link stateFiles};
 * a test may inject another.
 */
export interface StateFiles {
  /**
   * Publishes `bytes` atomically at `path` (see the module comment) and
   * returns their SHA-256 as 64 lower-case hexadecimal digits. On failure
   * the final name is left as it was, unless the failure came after the
   * rename, while flushing the directory.
   */
  readonly publish: (
    path: string,
    bytes: Uint8Array,
  ) => Effect.Effect<Sha256, StateFileFailed>
  /**
   * Publishes `bytes` at `path` as {@link StateFiles.publish} does, with
   * the temporary file, and so the final one, at mode 0600 whatever the
   * umask or the directory's mode. A stale temporary file is removed and
   * a new one created exclusively at 0600, so a descriptor already open
   * on the stale file never sees the new bytes; the mode is also set on
   * the new descriptor before the first byte is written.
   */
  readonly publishPrivate: (
    path: string,
    bytes: Uint8Array,
  ) => Effect.Effect<Sha256, StateFileFailed>
  /** Reads the whole file at `path` as bytes. */
  readonly read: (path: string) => Effect.Effect<Uint8Array, StateFileFailed>
  /**
   * Reads the whole file at `path`, or none when no file is there (review
   * item M02). Only a missing file is none; a file that is present but
   * cannot be read, such as a directory or one without permission, fails.
   */
  readonly readIfPresent: (
    path: string,
  ) => Effect.Effect<Option.Option<Uint8Array>, StateFileFailed>
}

/** The suffix of the temporary file a publish writes before renaming it. */
export const temporarySuffix = ".tmp"

/** The mode of a privately published file: read and write for its owner only. */
export const privateFileMode = 0o600

/** The reason recorded when a thrown value carries no message. */
const unknownReason = "unknown error"

const decodeSha256 = Schema.decodeUnknownEffect(Sha256)

/** The temporary path a publish of `path` writes: `<path>.tmp`. */
export const temporaryPathOf = (path: string): string =>
  `${path}${temporarySuffix}`

/** The SHA-256 of `bytes` as lower-case hexadecimal. */
export const sha256Of = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex")

/**
 * Writes through a temporary file opened as `file` says, flushes and
 * renames, then flushes the directory, then hashes.
 */
const publishWith =
  (file: TemporaryFile) =>
  (path: string, bytes: Uint8Array): Effect.Effect<Sha256, StateFileFailed> =>
    Effect.gen(function* () {
      const temporary = temporaryPathOf(path)
      yield* writeFlushed(path, temporary, bytes, file)
      yield* attempt(path, () => {
        renameSync(temporary, path)
      })
      yield* flushDirectoryWith(localDirectory)(path, dirname(path))
      return yield* digestOf(path, bytes)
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

/** Reads the file at `path`. */
const read = (path: string): Effect.Effect<Uint8Array, StateFileFailed> =>
  attempt(path, () => readFileSync(path))

/** The error code of a path that does not exist. */
const missingCode = "ENOENT"

/** Whether a thrown value is the file system's "no such file" error. */
const isMissing = (cause: unknown): boolean =>
  Predicate.hasProperty(cause, "code") && cause.code === missingCode

/** Reads the file at `path`, none when it does not exist. */
const readIfPresent = (
  path: string,
): Effect.Effect<Option.Option<Uint8Array>, StateFileFailed> =>
  Effect.try({
    try: () => Option.some<Uint8Array>(readFileSync(path)),
    catch: (cause) => cause,
  }).pipe(
    Effect.catch((cause) =>
      isMissing(cause)
        ? Effect.succeed(Option.none<Uint8Array>())
        : Effect.fail(new StateFileFailed({ path, reason: reasonOf(cause) })),
    ),
  )

/**
 * How a publish opens its temporary file: `open` creates or truncates it
 * and returns the descriptor, and `prepare` runs on that descriptor before
 * the first byte is written.
 */
interface TemporaryFile {
  readonly open: (temporary: string) => number
  readonly prepare: (descriptor: number) => void
}

/** A temporary file with the default mode, which the umask decides. */
const sharedTemporary: TemporaryFile = {
  open: (temporary) => openSync(temporary, "w"),
  prepare: () => undefined,
}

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
 * A temporary file at mode 0600: a stale one is removed, never reused,
 * and a new one is created exclusively at that mode; the mode is also set
 * on the descriptor, so a umask cannot leave it narrower than 0600.
 */
const privateTemporary: TemporaryFile = {
  open: (temporary) => {
    rmSync(temporary, { recursive: false, force: true })
    return openSync(temporary, exclusiveCreate(), privateFileMode)
  },
  prepare: (descriptor) => {
    fchmodSync(descriptor, privateFileMode)
  },
}

/** The production state files over the local file system. */
export const stateFiles: StateFiles = {
  publish: publishWith(sharedTemporary),
  publishPrivate: publishWith(privateTemporary),
  read,
  readIfPresent,
}

/**
 * Writes `bytes` to `temporary`, opened and prepared as `file` says, and
 * flushes them to storage. The descriptor is closed on every path; a
 * failure to close after the flush is logged and ignored, since the data
 * is already stored.
 */
const writeFlushed = (
  path: string,
  temporary: string,
  bytes: Uint8Array,
  file: TemporaryFile,
) =>
  Effect.acquireUseRelease(
    attempt(path, () => file.open(temporary)),
    (descriptor) =>
      attempt(path, () => {
        file.prepare(descriptor)
        writeAll(descriptor, bytes, 0)
        fsyncSync(descriptor)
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

/** The calls a directory flush makes, each throwing on failure. */
export interface DirectoryCalls {
  /** Opens `path` for reading and returns the descriptor. */
  readonly open: (path: string) => number
  /** Flushes the descriptor's directory entries to storage. */
  readonly fsync: (descriptor: number) => void
  /** Closes the descriptor. */
  readonly close: (descriptor: number) => void
}

/** The directory calls over the local file system. */
const localDirectory: DirectoryCalls = {
  open: (path) => openSync(path, "r"),
  fsync: fsyncSync,
  close: closeSync,
}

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

/** Runs a file call, turning what it throws into {@link StateFileFailed}. */
const attempt = <A>(
  path: string,
  call: () => A,
): Effect.Effect<A, StateFileFailed> =>
  Effect.try({
    try: call,
    catch: (cause) => new StateFileFailed({ path, reason: reasonOf(cause) }),
  })

/** A thrown value's message. */
const reasonOf = (cause: unknown): string =>
  Predicate.hasProperty(cause, "message") && Predicate.isString(cause.message)
    ? cause.message
    : unknownReason
