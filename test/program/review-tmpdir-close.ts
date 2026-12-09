// Test helper (dogfood-33 ruling 2; task review 3, F4; gate
// mxgn2izy-fbgl2w, F3): a starter whose client first reports its close
// through the launch's `onClose`, as the Runtime does from the child's
// `close`, and only then fails its exit with `RawOutputFailed`, keeping
// each step in order, so a test shows the sequence the ruling names and
// not only the exit's failure.
import { Effect, Option } from "effect"
import type {
  ClientLaunch,
  RawOutputFailed,
  StartClient,
} from "../../src/runtime/client-launch.ts"

/** The steps {@link closedThenFailing} takes, in the order it takes them. */
export const closeThenFailSteps = ["close reported", "exit failed"]

/**
 * Wraps the launch's `onClose` so the step is kept only when the Runtime
 * side really calls it; a launch with none keeps that instead.
 */
const reportClose = (launch: ClientLaunch, steps: Array<string>) =>
  Effect.sync(() => {
    Option.match(Option.fromNullishOr(launch.onClose), {
      onNone: () => steps.push("no close report"),
      onSome: (onClose) => {
        onClose()
        return steps.push("close reported")
      },
    })
  })

/**
 * `start` with each client's exit replaced: it reports the close, then
 * runs `ending`, which is given the steps to keep its own. Gives the
 * starter and the steps it took.
 */
const closedThen = (
  start: StartClient,
  ending: (steps: Array<string>) => Effect.Effect<never, RawOutputFailed>,
) => {
  const steps: Array<string> = []
  const starter: StartClient = (launch) =>
    Effect.map(start(launch), (running) => ({
      ...running,
      exit: Effect.andThen(reportClose(launch, steps), ending(steps)),
    }))
  return { starter, steps }
}

/** Keeps the step, then fails with `failed`. */
const failing = (failed: RawOutputFailed) => (steps: Array<string>) =>
  Effect.andThen(
    Effect.sync(() => steps.push("exit failed")),
    Effect.fail(failed),
  )

/** Keeps the step, then interrupts the fiber that waits. */
const interrupting = (steps: Array<string>) =>
  Effect.andThen(
    Effect.sync(() => steps.push("exit interrupted")),
    Effect.interrupt,
  )

/** The client reports the close, then its exit fails with `failed`. */
export const closedThenFailing = (
  start: StartClient,
  failed: RawOutputFailed,
) => closedThen(start, failing(failed))

/**
 * The client reports the close, then its exit is interrupted, which the
 * watch leaves as it was: only the close report can show it has exited.
 */
export const closedThenInterrupted = (start: StartClient) =>
  closedThen(start, interrupting)

/** The steps {@link closedThenInterrupted} takes, in order. */
export const closeThenInterruptSteps = ["close reported", "exit interrupted"]
