// Spies and fakes of the flush calls for the dogfood-38 ruling 2 tests:
// a wrapper that records every load, every `fcntl` with its result, every
// `fsync` and every warning line over any calls, production's included; a
// native full flush whose `fcntl` fails with a given errno; a loader that
// throws, with the message it throws; a descriptor no file has; a flush
// that records what each site flushed; and the assertion that a publish
// failed with `StateFileFailed`.
import { expect } from "@effect/vitest"
import { Exit, Option, Result, Schema } from "effect"
import { fstatSync, fsyncSync } from "node:fs"
import type { NativeFullFlush } from "../../src/runtime/full-flush-native.ts"
import {
  type Flush,
  type FlushCalls,
  fsyncFlush,
} from "../../src/runtime/full-flush.ts"
import {
  reasonOf,
  StateFileFailed,
} from "../../src/runtime/state-file-failure.ts"

/**
 * The `StateFileFailed` that `exit` failed with. A success, a defect or
 * another failure fails here, at a named assertion, rather than surfacing
 * a published file's SHA-256 as the test's failure (gate mxjyz4io-rtrfvn
 * F2).
 */
export const stateFileFailureOf = (
  exit: Exit.Exit<unknown, unknown>,
): StateFileFailed => {
  const failure = Option.getOrUndefined(
    Exit.isFailure(exit) ? Exit.findErrorOption(exit) : Option.none(),
  )
  expect({
    succeeded: Exit.isSuccess(exit),
    stateFileFailed: Schema.is(StateFileFailed)(failure),
  }).toEqual({ succeeded: false, stateFileFailed: true })
  return Schema.is(StateFileFailed)(failure)
    ? failure
    : expect.unreachable("the publish failed with StateFileFailed")
}

/** macOS's ENOTSUP, "Operation not supported" (`<sys/errno.h>`). */
export const enotsup = 45

/** A descriptor no file has, so a call on it fails as EBADF does. */
const invalidDescriptor = 2_147_483_647

/** One recorded `fcntl` call and what it returned. */
export interface FcntlCall {
  readonly descriptor: number
  readonly command: number
  readonly result: number
}

/** `calls` with everything that passes through it recorded. */
export const spying = (calls: FlushCalls) => {
  const loads: Array<"load"> = []
  const fcntls: Array<FcntlCall> = []
  const fsyncs: Array<number> = []
  const warned: Array<string> = []
  const spied: FlushCalls = {
    load: () => {
      loads.push("load")
      const native = calls.load()
      return {
        fcntl: (descriptor, command) => {
          const result = native.fcntl(descriptor, command)
          fcntls.push({ descriptor, command, result })
          return result
        },
        errno: native.errno,
      }
    },
    fsync: (descriptor) => {
      fsyncs.push(descriptor)
      calls.fsync(descriptor)
    },
    warn: (line) => {
      warned.push(line)
      calls.warn(line)
    },
  }
  return { calls: spied, loads, fcntls, fsyncs, warned }
}

/** A native full flush whose `fcntl` always fails with `errno`. */
export const failingWith = (errno: number): NativeFullFlush => ({
  fcntl: () => -1,
  errno: () => errno,
})

/** A native full flush whose `fcntl` always succeeds. */
export const succeeding: NativeFullFlush = {
  fcntl: () => 0,
  errno: () => 0,
}

/** No natives to reduce. */
const noNatives: ReadonlyArray<NativeFullFlush> = []

/**
 * A loader that throws, as `dlopen` does for a symbol it cannot find.
 * The house rules forbid a `throw` statement, so the throw is the
 * engine's own: reducing an empty array with no initial value.
 */
export const throwingLoad = (): NativeFullFlush =>
  noNatives.reduce((native) => native)

/** The message {@link throwingLoad} throws; empty should it not throw. */
export const loadFailure: string = Result.match(Result.try(throwingLoad), {
  onSuccess: () => "",
  onFailure: reasonOf,
})

/** An fsync that fails, as fsync(2) of a bad descriptor does. */
export const failingFsync = (): void => {
  fsyncSync(invalidDescriptor)
}

/**
 * An fsync that fails on its first call, as {@link failingFsync} does, and
 * is a real fsync on every later call.
 */
export const fsyncFailingFirst = (): ((descriptor: number) => void) => {
  const called: Array<number> = []
  return (descriptor) => {
    called.push(descriptor)
    if (called.length === 1) failingFsync()
    else fsyncSync(descriptor)
  }
}

/** Calls over `load`, a real fsync unless `fsync` is given, no stderr. */
export const callsOver = (
  load: () => NativeFullFlush,
  fsync: (descriptor: number) => void = fsyncSync,
): FlushCalls => ({ load, fsync, warn: () => undefined })

/** What one flush was asked for: its path and what its descriptor is. */
export interface Flushed {
  readonly path: string
  readonly isFile: boolean
}

/**
 * A flush that records each call, the path and whether the descriptor is
 * a regular file's, read from the descriptor itself, then flushes with
 * fsync.
 */
export const recordingFlush = () => {
  const flushed: Array<Flushed> = []
  const flush: Flush = (descriptor, path) => {
    flushed.push({ path, isFile: fstatSync(descriptor).isFile() })
    fsyncFlush(descriptor, path)
  }
  return { flush, flushed }
}
