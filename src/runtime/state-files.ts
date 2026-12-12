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
// receives the new bytes. Every flush of a publish goes through the
// `Flush` the capability is built over (full-flush.ts; dogfood-38 ruling
// 2): Program builds production's with the platform's mechanism.
import { Effect, Option, Predicate } from "effect"
import { readFileSync } from "node:fs"
import type { Sha256 } from "../domain/session.ts"
import { type Flush, fsyncFlush } from "./full-flush.ts"
import { attempt, reasonOf, StateFileFailed } from "./state-file-failure.ts"
import {
  privateTemporary,
  publishWith,
  sharedTemporary,
} from "./state-file-publish.ts"

/** The publishing half of {@link StateFiles}. */
interface StatePublishing {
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
}

/** The reading half of {@link StateFiles}. */
interface StateReading {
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

/**
 * Reads and publishes state files. Production's is Program's
 * `productionStateFiles`, built with {@link stateFilesWith}; a test may
 * inject another.
 */
export interface StateFiles extends StatePublishing, StateReading {}

/** The error code of a path that does not exist. */
const missingCode = "ENOENT"

// The functions below stay above `stateFiles`, which lists them, through
// `stateFilesWith`, as the module loads.
/** Reads the file at `path`. */
const read = (path: string): Effect.Effect<Uint8Array, StateFileFailed> =>
  attempt(path, () => readFileSync(path))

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
 * The state files over the local file system whose publishes flush the
 * file and the directory with `flush` (dogfood-38 ruling 2).
 */
export const stateFilesWith = (flush: Flush): StateFiles => ({
  publish: publishWith(flush, sharedTemporary),
  publishPrivate: publishWith(flush, privateTemporary),
  read,
  readIfPresent,
})

/**
 * The state files whose publishes flush with fsync(2) alone, on every
 * platform: production's reads, and the publishes of tests. A production
 * publish goes through Program's `productionStateFiles`, never this
 * (test/program/production-flush-wiring.test.ts).
 */
export const stateFiles: StateFiles = stateFilesWith(fsyncFlush)
