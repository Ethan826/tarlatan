// Whether a launch's client may still be running (dogfood-33 ruling 2;
// owner, task review 2, F1): a launch's temporary directory is removed
// once the client never started or is known to have exited, and left in
// place while it may still run, since the client is detached by design
// and nothing signals it or waits for it (spawn.ts). The watch wraps the
// starter: it holds "may run" from the start's request until the Runtime
// reports the client's close (`ClientLaunch.onClose`, called from the
// child's `close` whether or not anything awaits the exit, so a close
// seen during the start-time listing or before a failed `Launched`
// append counts; review F1), until the starter fails with
// `ClientStartFailed`, which means nothing was started, or until the
// client's `exit` completes, which the Runtime does only once it has seen
// the close, even when it then fails with `RawOutputFailed` (a starter
// that reports no close, as a test's fake, is covered by this last). An
// interruption leaves it as it was: an interrupted start or wait may have
// a running client. The flag is a `MutableRef`, since the close is
// reported from a Node callback, outside any fiber.
import { Boolean as Bool, Effect, Exit, MutableRef } from "effect"
import type { ClientLaunch, StartClient } from "../runtime/client-launch.ts"

/** One launch's view of its client; see the module comment. */
export interface ClientWatch {
  /** Whether the client may still be running. */
  readonly mayRun: Effect.Effect<boolean>
  /** `start` with the watch kept up to date by its outcome. */
  readonly watched: (start: StartClient) => StartClient
}

/** A fresh watch: no client started yet. */
export const clientWatch: Effect.Effect<ClientWatch> = Effect.sync(() => {
  const mayRun = MutableRef.make(false)
  return {
    mayRun: Effect.sync(() => MutableRef.get(mayRun)),
    watched: watchedWith(mayRun),
  }
})

/** The starter that keeps `mayRun` as the module comment says. */
const watchedWith =
  (mayRun: MutableRef.MutableRef<boolean>) =>
  (start: StartClient): StartClient =>
  (launch) =>
    Effect.gen(function* () {
      yield* Effect.sync(() => MutableRef.set(mayRun, true))
      const running = yield* Effect.tapError(
        start(closeReported(launch, mayRun)),
        () => exited(mayRun),
      )
      return {
        ...running,
        exit: Effect.onExit(running.exit, closedUnlessInterrupted(mayRun)),
      }
    })

/**
 * `launch` with the Runtime's report of the close clearing `mayRun`
 * before any report the launch already carried.
 */
const closeReported = (
  launch: ClientLaunch,
  mayRun: MutableRef.MutableRef<boolean>,
): ClientLaunch => ({
  ...launch,
  onClose: () => {
    MutableRef.set(mayRun, false)
    launch.onClose?.()
  },
})

/** Marks the client exited. */
const exited = (mayRun: MutableRef.MutableRef<boolean>) =>
  Effect.sync(() => {
    MutableRef.set(mayRun, false)
  })

/**
 * Marks the client exited once its `exit` completed with its close seen,
 * whether it succeeded or failed; an interrupted wait leaves it running.
 */
const closedUnlessInterrupted =
  (mayRun: MutableRef.MutableRef<boolean>) =>
  (exit: Exit.Exit<unknown, unknown>): Effect.Effect<void> =>
    Bool.match(Exit.hasInterrupts(exit), {
      onTrue: () => Effect.void,
      onFalse: () => exited(mayRun),
    })
