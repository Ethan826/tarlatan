// A client's raw output file: the sinks its pipes write to, the calls
// over the local file system, and the first write failure kept for the
// exit to report. spawn.ts attaches them to the child it starts.
import {
  type Cause,
  type Deferred,
  Effect,
  MutableRef,
  Option,
  Predicate,
  type Queue,
  Result,
} from "effect"
import { closeSync, openSync, writeSync } from "node:fs"
import type { ClientExit } from "../domain/process.ts"
import { RawOutputFailed, type RawFileCalls } from "./client-launch.ts"

/** Where a client's output goes while it runs. */
export interface OutputSinks {
  readonly files: RawFileCalls
  readonly raw: number
  readonly rawPath: string
  readonly rawFailure: MutableRef.MutableRef<Option.Option<RawOutputFailed>>
  readonly stdout: Queue.Queue<Uint8Array, Cause.Done>
  readonly exit: Deferred.Deferred<ClientExit, RawOutputFailed>
}

/** The raw-file calls over the local file system. */
export const localRawFile: RawFileCalls = {
  open: (path) => openSync(path, "a"),
  append: (descriptor, bytes) => {
    writeAll(descriptor, bytes, 0)
  },
  close: closeSync,
}

/**
 * Appends one chunk to the raw file, unless an earlier write already failed.
 */
export const appendRaw = (sinks: OutputSinks, chunk: Uint8Array) => {
  if (Option.isSome(MutableRef.get(sinks.rawFailure))) return
  recordRawFailure(
    sinks,
    Result.try(() => {
      sinks.files.append(sinks.raw, chunk)
    }),
  )
}

/** The exit, or the first raw-file failure. */
export const exitOutcome = (
  sinks: OutputSinks,
  exit: ClientExit,
): Effect.Effect<ClientExit, RawOutputFailed> =>
  Option.match(MutableRef.get(sinks.rawFailure), {
    onNone: () => Effect.succeed(exit),
    onSome: Effect.fail,
  })

/** Keeps the first raw-file failure, for the exit to report. */
export const recordRawFailure = <A>(
  sinks: OutputSinks,
  attempt: Result.Result<A, unknown>,
) => {
  if (
    Result.isSuccess(attempt) ||
    Option.isSome(MutableRef.get(sinks.rawFailure))
  )
    return
  const failure = new RawOutputFailed({
    rawPath: sinks.rawPath,
    reason: reasonOf(attempt.failure),
  })
  MutableRef.set(sinks.rawFailure, Option.some(failure))
}

/**
 * Writes `bytes` from `offset` to the end, repeating while `writeSync`
 * writes fewer than asked; returns the bytes written. A self tail call,
 * which Bun runs without growing the stack.
 */
export const writeAll = (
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

/** A thrown value's message. */
export const reasonOf = (cause: unknown): string =>
  Predicate.hasProperty(cause, "message") && Predicate.isString(cause.message)
    ? cause.message
    : unknownReason

/** The reason recorded when a thrown value carries no message. */
export const unknownReason = "unknown error"
