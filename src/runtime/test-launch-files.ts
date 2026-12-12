// The file system work of a launch with test commands (design
// 2026-11-30-agent-run-tests-design.md, "The profile", "Preflight",
// "Removing the temporary directory"; dogfood-11 rulings 3, 4, 7 and 8):
// whether a program is an executable regular file, without starting it;
// real paths; the launcher, written with exclusive creation over a
// removed predecessor; the temporary directory, mode 0700, with the device
// and inode it was made with (temporary-directory.ts); an entry's identity
// read without following a link; whether a directory is the user's own; a
// rename; and where the running tarlatan's own files are. Features decides
// on what these read.
import { Effect, Option } from "effect"
import {
  accessSync,
  closeSync,
  constants,
  fchmodSync,
  openSync,
  renameSync,
  rmSync,
  statSync,
  writeSync,
} from "node:fs"
import { resolve } from "node:path"
import { TextEncoder } from "node:util"
import type { TestLaunchFilesFailed } from "../domain/test-commands.ts"
import { fileCall } from "./file-call.ts"
import type { Flush } from "./full-flush.ts"

/** A launch's temporary directory and its maker; see temporary-directory.ts. */
export {
  type MadeDirectory,
  makeTemporaryDirectory,
} from "./temporary-directory.ts"

/** The launcher's mode: read and execute for its owner only (ruling 4). */
const launcherMode = 0o500

/**
 * The running tarlatan's root, as this module's location gives it:
 * two directories above `src/runtime` (ruling 4). Program takes its real
 * path; it holds `src/facade/tl-test.ts` and `node_modules`.
 */
export const runningTarlatanRoot = `${import.meta.dirname}/../..`

/**
 * The running tarlatan's working directory, as an absolute path
 * (`path.resolve(".")`), from which a relative or empty `PATH` entry is
 * resolved when Node is looked for (ruling 4; correction 3, finding F3).
 * Program reads it once, at construction.
 */
export const workingDirectory: Effect.Effect<string> = Effect.sync(() =>
  resolve("."),
)

/**
 * Whether `path` names an executable regular file, following links:
 * stat(2), which never opens the entry, finds a regular file, and only
 * then access(2) grants execute permission. A FIFO, direct or behind a
 * link, is refused before anything could open it, so preflight cannot
 * block while the project lock is held (review finding F4). Starts no
 * process; never fails (design "Preflight").
 */
export const isExecutableFile = (path: string): Effect.Effect<boolean> =>
  Effect.sync(() =>
    Option.getOrElse(
      Option.liftThrowable(
        () => statSync(path).isFile() && grantsExecute(path),
      )(),
      () => false,
    ),
  )

/**
 * Writes the launcher at `path` (ruling 4): whatever file was there is
 * removed, then a new one is created exclusively, without following a
 * link, at mode 0500, so no descriptor open on a predecessor sees the new
 * text; the mode is set again on the descriptor, the text written and
 * flushed with `flush` (full-flush.ts; dogfood-38 ruling 2). Fails with
 * {@link TestLaunchFilesFailed}.
 */
export const writeLauncherWith =
  (flush: Flush) =>
  (path: string, text: string): Effect.Effect<void, TestLaunchFilesFailed> =>
    Effect.acquireUseRelease(
      fileCall(path, () => {
        rmSync(path, { recursive: false, force: true })
        return openSync(path, exclusiveCreate(), launcherMode)
      }),
      (descriptor) =>
        fileCall(path, () => {
          fchmodSync(descriptor, launcherMode)
          writeAll(descriptor, new TextEncoder().encode(text), 0)
          flush(descriptor, path)
        }),
      (descriptor) =>
        Effect.ignore(
          fileCall(path, () => {
            closeSync(descriptor)
          }),
          { log: true },
        ),
    )

/**
 * Renames `from` to `to` in one step (rename(2)). Fails with
 * {@link TestLaunchFilesFailed} naming `from`.
 */
export const renameEntry = (
  from: string,
  to: string,
): Effect.Effect<void, TestLaunchFilesFailed> =>
  fileCall(from, () => {
    renameSync(from, to)
  })

/**
 * True when access(2) grants the process execute permission on `path`; throws
 * otherwise.
 */
const grantsExecute = (path: string): boolean => {
  accessSync(path, constants.X_OK)
  return true
}

/**
 * The open(2) flags of the launcher: write only, created by this open, failing
 * when anything, a link included, is there.
 */
const exclusiveCreate = (): number =>
  constants.O_WRONLY |
  constants.O_CREAT |
  constants.O_EXCL |
  constants.O_NOFOLLOW

/**
 * Writes `bytes` from `offset` to the end, repeating while `writeSync` writes
 * fewer; a self tail call.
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
