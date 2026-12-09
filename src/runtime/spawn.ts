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
// constraints"). A spawn that throws instead of starting (Bun refuses a
// NUL in argv so) started nothing: it fails with `ClientStartFailed`, the
// raw file closed, as a start that emits `error` does (dogfood-33 ruling
// 2; gate mxgn2izy-fbgl2w, F1).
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
import { LocalZone } from "../domain/launcher.ts"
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

/** The pipes of a started client: no input, piped stdout and stderr. */
const clientStdio = ["ignore", "pipe", "pipe"] as const

/**
 * Starts a child as `node:child_process`'s `spawn` does: it returns the
 * child, or throws when it refuses the call outright.
 */
export type SpawnChild = (
  file: string,
  args: ReadonlyArray<string>,
  options: {
    readonly cwd: string
    readonly env: Readonly<Record<string, string>>
    readonly detached: true
    readonly stdio: readonly ["ignore", "pipe", "pipe"]
  },
) => ChildProcess

/**
 * The client starter over injected raw-file calls, child spawning, process
 * listing and start-time reading. Production uses {@link startClientWith};
 * a test injects raw-file calls that fail or a spawn that throws.
 */
export const startClientSpawning =
  (files: RawFileCalls, spawnChild: SpawnChild) =>
  (readProcesses: ReadProcesses, readStartTime: ReadStartTime): StartClient =>
  (launch) =>
    Effect.gen(function* () {
      const sinks = yield* sinksFor(files, launch)
      const pid = yield* started(launch, sinks, spawnChild)
      const listing = yield* Effect.option(readProcesses(new LocalZone()))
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
 * `node:child_process`'s `spawn` as a {@link SpawnChild}: the process gate
 * lets the name be used only as a callee, so it is called here.
 */
const spawnClient: SpawnChild = (file, args, options) =>
  spawn(file, args, {
    cwd: options.cwd,
    env: options.env,
    detached: true,
    stdio: clientStdio,
  })

/**
 * {@link startClientSpawning} with `node:child_process`'s `spawn`; a test
 * injects raw-file calls that fail.
 */
export const startClientOver = (files: RawFileCalls) =>
  startClientSpawning(files, spawnClient)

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

/** Resumes a start with its pid or its failure. */
type ResumeStart = (started: Effect.Effect<number, ClientStartFailed>) => void

/**
 * Spawns the client with its handlers attached before any output can
 * arrive, and resumes with its pid once it has started or with the
 * failure when it could not. After a failed start the child still emits
 * `close`, which closes the raw file; a spawn that throws leaves no child,
 * so the raw file is closed here.
 */
const started = (
  launch: ClientLaunch,
  sinks: OutputSinks,
  spawnChild: SpawnChild,
) =>
  Effect.callback<number, ClientStartFailed>((resume) => {
    const [file, ...args] = launch.argv
    const spawned = Result.try(() =>
      spawnChild(file, args, {
        cwd: launch.cwd,
        env: launch.env,
        detached: true,
        stdio: clientStdio,
      }),
    )
    Result.match(spawned, {
      onSuccess: (child) => {
        watchStart(child, sinks, launch, resume)
      },
      onFailure: (cause) => {
        resume(refusedSpawn(launch, sinks, cause))
      },
    })
  })

/** Attaches the output, then resumes once the child starts or fails to. */
const watchStart = (
  child: ChildProcess,
  sinks: OutputSinks,
  launch: ClientLaunch,
  resume: ResumeStart,
) => {
  attachOutput(child, sinks, launch)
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
}

/**
 * A spawn that threw: nothing started, so the raw file is closed, a close
 * failure unreported, and the start fails with the thrown reason.
 */
const refusedSpawn = (
  launch: ClientLaunch,
  sinks: OutputSinks,
  cause: unknown,
) =>
  Effect.andThen(
    Effect.sync(() =>
      Result.try(() => {
        sinks.files.close(sinks.raw)
      }),
    ),
    Effect.fail(
      new ClientStartFailed({ argv: launch.argv, reason: reasonOf(cause) }),
    ),
  )

/**
 * Appends both streams to the raw file, queues stdout, and on `close`
 * first reports it to `launch.onClose`, then settles the exit.
 */
const attachOutput = (
  child: ChildProcess,
  sinks: OutputSinks,
  launch: ClientLaunch,
) => {
  child.stdout.on("data", (chunk) => {
    appendRaw(sinks, chunk)
    Queue.offerUnsafe(sinks.stdout, chunk)
  })
  child.stderr.on("data", (chunk) => {
    appendRaw(sinks, chunk)
  })
  child.on("close", (code, signal) => {
    launch.onClose?.()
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
