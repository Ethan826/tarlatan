// The flush capability (dogfood-38 ruling 2): how a written file or a
// directory's entries reach stable storage. Every flush in Runtime goes
// through a `Flush` that Program injects: the state-file publish, the
// target binding and the `tl-test` launcher. This module is the only one
// that calls `node:fs`'s fsync.
//
// Two mechanisms. The full flush with fallback, for macOS, calls
// `fcntl(fd, F_FULLFSYNC)`, which also asks the drive to flush its cache;
// when that fails with an errno (ENOTSUP on a file system without it) it
// calls fsync(2) on the same descriptor, which is the durability before
// this ruling, and the first such fallback of a process writes one line
// to stderr naming the path (escaped, so it stays one line) and the
// errno, saying it is falling back, before its fsync runs. When
// the native symbol cannot be loaded the flush throws what the loader
// threw: no fallback and no skip. The other mechanism is fsync(2) alone,
// and it never calls the native loader. Domain's `flushMechanismFor`
// chooses between them from the platform's name, which Program reads
// from `hostPlatform`.
import { MutableRef, Option, String as Str } from "effect"
import { fsyncSync, writeSync } from "node:fs"
import { platform } from "node:os"
import { TextEncoder } from "node:util"
import { reversiblyPrintable } from "../domain/printable.ts"
import {
  fcntlFailed,
  fullFsyncCommand,
  loadNativeFullFlush,
  type NativeFullFlush,
} from "./full-flush-native.ts"

/**
 * Flushes the open `descriptor` to stable storage as far as the mechanism
 * allows; `path` is what the descriptor was opened on, a file or a
 * directory, for the fallback's stderr line. Throws on failure, as
 * `node:fs`'s fsync does, so a caller's file-call wrapper turns the throw
 * into its own typed failure.
 */
export type Flush = (descriptor: number, path: string) => void

/** The calls a flush is built over; a test passes spies. */
export interface FlushCalls {
  /**
   * Loads the native full flush; throws when the symbol cannot be loaded.
   * Called on the first full flush, and never by the fsync mechanism.
   */
  readonly load: () => NativeFullFlush
  /** fsync(2) on the descriptor; throws on failure. */
  readonly fsync: (descriptor: number) => void
  /** Writes one line for the owner, on stderr in production. */
  readonly warn: (line: string) => void
}

/** What a full flush keeps between calls. */
interface FlushState {
  /** The loaded native calls, once a load has succeeded. */
  readonly native: MutableRef.MutableRef<Option.Option<NativeFullFlush>>
  /** Whether the fallback's line has been written. */
  readonly warned: MutableRef.MutableRef<boolean>
}

/** The descriptor of the process's standard error. */
const stderrDescriptor = 2

/**
 * The platform's name as Node's `os.platform()` reports it, read once as
 * this module loads. Program passes it to Domain's `flushMechanismFor`;
 * Program may not read `process.platform` itself (the process gate).
 */
export const hostPlatform: string = platform()

/**
 * Writes `line` and a newline to stderr with one write(2); a failed or
 * short write is ignored, since the line is a notice and the flush it
 * reports has already been decided.
 */
export const stderrLine = (line: string): void => {
  const bytes = new TextEncoder().encode(`${line}\n`)
  Option.liftThrowable(() =>
    writeSync(stderrDescriptor, bytes, 0, bytes.byteLength),
  )()
}

/**
 * Production's calls: the `bun:ffi` binding of libc's `fcntl`,
 * `node:fs`'s fsync and stderr.
 */
export const productionFlushCalls: FlushCalls = {
  load: loadNativeFullFlush,
  fsync: (descriptor) => {
    fsyncSync(descriptor)
  },
  warn: stderrLine,
}

/**
 * The line the first fallback of a process writes, before its fsync runs:
 * the path whose flush is falling back, written with Domain's
 * `reversiblyPrintable` so a line feed or control character in it cannot
 * split or alter the one line, and the errno `F_FULLFSYNC` failed with.
 */
export const fallbackLine = (path: string, errno: number): string =>
  Str.ReducerConcat.combineAll([
    `tarlatan: F_FULLFSYNC failed on ${reversiblyPrintable(path)} `,
    `(errno ${String(errno)}); falling back to fsync, which does not flush `,
    "the drive's cache",
  ])

/**
 * The fsync mechanism over `calls`: fsync(2) on the descriptor and
 * nothing else. It never calls `calls.load` or `calls.warn`.
 */
export const fsyncFlushWith =
  (calls: FlushCalls): Flush =>
  (descriptor) => {
    calls.fsync(descriptor)
  }

/**
 * The full flush with fallback over `calls` (see the module comment). The
 * native calls are loaded on the first flush and kept; a load that throws
 * is not kept, so the next flush tries again and throws again. The one
 * stderr line is counted per value this returns, so Program builds one
 * for the process.
 */
export const fullFlushWith = (calls: FlushCalls): Flush =>
  flushOver(calls, {
    native: MutableRef.make(Option.none<NativeFullFlush>()),
    warned: MutableRef.make(false),
  })

/**
 * fsync(2) alone through production's calls: what the Runtime constants
 * that tests use directly (`stateFiles`) flush with. Production's flush is
 * Program's `productionFlush`.
 */
export const fsyncFlush: Flush = fsyncFlushWith(productionFlushCalls)

/** One full flush: the native call, then the fallback when it failed. */
const flushOver =
  (calls: FlushCalls, state: FlushState): Flush =>
  (descriptor, path) => {
    Option.match(failedErrno(loaded(calls, state), descriptor), {
      onNone: () => undefined,
      onSome: (errno) => {
        fellBack(calls, state, { descriptor, path, errno })
      },
    })
  }

/** The native calls, loaded now when no earlier flush loaded them. */
const loaded = (calls: FlushCalls, state: FlushState): NativeFullFlush =>
  Option.getOrElse(MutableRef.get(state.native), () =>
    kept(state, calls.load()),
  )

/** Keeps `native` for the later flushes and returns it. */
const kept = (state: FlushState, native: NativeFullFlush): NativeFullFlush => {
  MutableRef.set(state.native, Option.some(native))
  return native
}

/**
 * Calls `fcntl(descriptor, F_FULLFSYNC)`: none when it succeeded, which
 * fcntl(2) reports with any value but -1, otherwise the errno it left.
 */
const failedErrno = (
  native: NativeFullFlush,
  descriptor: number,
): Option.Option<number> =>
  native.fcntl(descriptor, fullFsyncCommand) === fcntlFailed
    ? Option.some(native.errno())
    : Option.none()

/**
 * The fallback: the stderr line when this is the first fallback, written
 * before the fallback runs so a fallback that fails is still reported and
 * a later one is not reported as the first; then fsync(2) on the same
 * descriptor, which throws when it fails as it did before the full flush
 * existed.
 */
const fellBack = (
  calls: FlushCalls,
  state: FlushState,
  failed: {
    readonly descriptor: number
    readonly path: string
    readonly errno: number
  },
): void => {
  if (MutableRef.compareAndSet(state.warned, false, true))
    calls.warn(fallbackLine(failed.path, failed.errno))
  calls.fsync(failed.descriptor)
}
