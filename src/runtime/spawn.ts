// Starting a client (plan "Injected capabilities", `StartClient`; write
// protocol steps 5 and 6). The client runs with exactly the given argv,
// directory and environment, nothing inherited, as the leader of a new
// session and process group (`detached`), so its group id is its pid.
// Stdin reads from /dev/null. Every byte of stdout and stderr is appended
// to the raw file as it arrives, in arrival order; stdout alone is
// streamed as lines. The leader's start time is read once, right after
// spawn, through the injected process listing (plan "Process evidence").
// Nothing here sends a signal: the declared child type has no `kill`, and
// interrupting a consumer leaves the client running (plan "Global
// constraints").
import {
  type Cause,
  Deferred,
  Effect,
  MutableRef,
  Option,
  Queue,
  Result,
  Stream,
} from "effect"
import { spawn, type ChildProcess } from "node:child_process"
import { ClientStartFailed, type ClientExit } from "../domain/process.ts"
import {
  type ClientLaunch,
  RawOutputFailed,
  type RawFileCalls,
  type ReadStartTime,
  type StartClient,
} from "./client-launch.ts"
import type { ReadProcesses } from "./processes.ts"
import {
  appendRaw,
  exitOutcome,
  localRawFile,
  type OutputSinks,
  reasonOf,
  recordRawFailure,
} from "./raw-output.ts"
import { stdoutLines } from "./stdout-lines.ts"

export type {
  ClientLaunch,
  RawFileCalls,
  ReadStartTime,
  RunningClient,
  StartClient,
} from "./client-launch.ts"
export { RawOutputFailed } from "./client-launch.ts"
export { localRawFile } from "./raw-output.ts"

/** The pipes of a started client: no input, piped stdout and stderr. */
const clientStdio = ["ignore", "pipe", "pipe"] as const

/**
 * The client starter over injected raw-file calls, process listing and
 * start-time reading. Production uses {@link startClientWith}; a test
 * injects raw-file calls that fail.
 */
export const startClientOver =
  (files: RawFileCalls) =>
  (readProcesses: ReadProcesses, readStartTime: ReadStartTime): StartClient =>
  (launch) =>
    Effect.gen(function* () {
      const sinks = yield* sinksFor(files, launch)
      const pid = yield* started(launch, sinks)
      const listing = yield* Effect.option(readProcesses())
      return {
        pid,
        pgid: pid,
        leaderStartedAt: Option.flatMap(listing, (text) =>
          readStartTime(text, pid),
        ),
        lines: stdoutLines(Stream.fromQueue(sinks.stdout)),
        exit: Deferred.await(sinks.exit),
      }
    })

/**
 * The client starter Program receives with `readProcesses` and Format's
 * `startTimeOf`: {@link startClientOver} the local file system.
 */
export const startClientWith = startClientOver(localRawFile)

/** Opens the raw file for appending and makes the stdout queue and the exit. */
const sinksFor = (files: RawFileCalls, launch: ClientLaunch) =>
  Effect.gen(function* () {
    const raw = yield* Effect.try({
      try: () => files.open(launch.rawPath),
      catch: (cause) =>
        new ClientStartFailed({ argv: launch.argv, reason: reasonOf(cause) }),
    })
    return {
      files,
      raw,
      rawPath: launch.rawPath,
      rawFailure: MutableRef.make(Option.none<RawOutputFailed>()),
      stdout: yield* Queue.unbounded<Uint8Array, Cause.Done>(),
      exit: yield* Deferred.make<ClientExit, RawOutputFailed>(),
    } satisfies OutputSinks
  })

/**
 * Spawns the client with its handlers attached before any output can
 * arrive, and resumes with its pid once it has started or with the
 * failure when it could not. After a failed start the child still emits
 * `close`, which closes the raw file.
 */
const started = (launch: ClientLaunch, sinks: OutputSinks) =>
  Effect.callback<number, ClientStartFailed>((resume) => {
    const [file, ...args] = launch.argv
    const child = spawn(file, args, {
      cwd: launch.cwd,
      env: launch.env,
      detached: true,
      stdio: clientStdio,
    })
    attachOutput(child, sinks)
    child.on("spawn", () => {
      resume(pidOf(launch, child))
    })
    child.on("error", (error) => {
      resume(
        Effect.fail(
          new ClientStartFailed({ argv: launch.argv, reason: error.message }),
        ),
      )
    })
  })

/**
 * Appends both streams to the raw file, queues stdout, and settles the exit on
 * `close`.
 */
const attachOutput = (child: ChildProcess, sinks: OutputSinks) => {
  child.stdout.on("data", (chunk) => {
    appendRaw(sinks, chunk)
    Queue.offerUnsafe(sinks.stdout, chunk)
  })
  child.stderr.on("data", (chunk) => {
    appendRaw(sinks, chunk)
  })
  child.on("close", (code, signal) => {
    Queue.endUnsafe(sinks.stdout)
    recordRawFailure(
      sinks,
      Result.try(() => {
        sinks.files.close(sinks.raw)
      }),
    )
    const exit = {
      code: Option.fromNullishOr(code),
      signal: Option.fromNullishOr(signal),
    }
    Deferred.doneUnsafe(sinks.exit, exitOutcome(sinks, exit))
  })
}

/**
 * The started child's pid, which Node and Bun set before `spawn` is emitted.
 */
const pidOf = (launch: ClientLaunch, child: ChildProcess) =>
  Effect.fromOption(
    Option.fromNullishOr(child.pid),
    () =>
      new ClientStartFailed({
        argv: launch.argv,
        reason: "no pid after spawn",
      }),
  )
