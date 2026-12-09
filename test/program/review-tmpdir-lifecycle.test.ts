// Dogfood-33 ruling 2 (owner, F4; task review 2, F1; task review 3, F2
// and F4): for a Codex review, the Codex editor and Claude editing with
// test commands, the temporary directory is a resource whose release is a
// finalizer. It is gone, and not left under `removed/`, after a clean
// run, after the client fails to start, and after the client's close is
// reported through the launch's `onClose` and `running.exit` then fails
// with `RawOutputFailed`, the two steps kept in that order (gate
// mxgn2izy-fbgl2w, F3; task review's own launch path is in
// review-tmpdir-task-review.test.ts). While
// the client may still run (held live in its wait, then the command's
// fiber interrupted) the command returns, the directory is left in place
// with exactly one stderr line naming it, and it is there, as the client
// sees it, before and after. Each case that expects the directory gone
// also shows it existed as the client started, the client's `TMPDIR`
// equal to it for the Codex users (review W1; mxggs2d8-338ifr R1), so it
// fails where no directory is made. Counterexamples: removal on the
// success path only; removal while the client runs; exit counted only
// when `running.exit` succeeds. The interruption test of Claude editing,
// which expected no warning before, is updated in
// test-launch-kept-files.test.ts (ruling 8). New behavior; at the base
// (fe5c0d1) a Codex review makes no directory, and the others remove
// theirs on success only.
import { describe, expect, it } from "@effect/vitest"
import { Deferred, Effect, Exit, Fiber } from "effect"
import { existsSync } from "node:fs"
import { RawOutputFailed } from "../../src/runtime/client-launch.ts"
import type { ClientLaunch } from "../../src/runtime/client-launch.ts"
import {
  changedRun,
  expectSeenBy,
  heldLive,
  leftUnderRemoved,
  leftWarning,
  madeAtStart,
  observingStarts,
  type ScratchUser,
  scratchUsers,
  startingWith,
  temporaryDirectories,
} from "./review-tmpdir-harness.ts"
import {
  closedThenFailing,
  closedThenInterrupted,
  closeThenFailSteps,
  closeThenInterruptSteps,
} from "./review-tmpdir-close.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"

/** A clean run leaves no temporary directory and no warning. */
const cleanRun = (user: ScratchUser) => (harness: Harness) =>
  Effect.gen(function* () {
    const launch = yield* user.ready(harness)
    harness.client.enqueue(launch.script)
    const observed = observingStarts(launch.context, launch.scratch)
    const exit = yield* Effect.exit(launch.run(observed.context))
    expect(Exit.isSuccess(exit)).toBe(true)
    madeAtStart(user, observed.seen)
    expect(temporaryDirectories(launch.scratch)).toEqual([])
    expect(leftUnderRemoved(launch.scratch)).toEqual([])
    expect(harness.warned).toEqual([])
  })

/** A client that never starts: the directory is removed, nothing warned. */
const startFails = (user: ScratchUser) => (harness: Harness) =>
  Effect.gen(function* () {
    const launch = yield* user.ready(harness)
    harness.inject.startFails = true
    const observed = observingStarts(launch.context, launch.scratch)
    const exit = yield* Effect.exit(launch.run(observed.context))
    expect(Exit.isFailure(exit)).toBe(true)
    madeAtStart(user, observed.seen)
    expect(temporaryDirectories(launch.scratch)).toEqual([])
    expect(leftUnderRemoved(launch.scratch)).toEqual([])
    expect(harness.warned).toEqual([])
  })

/**
 * The client's close reported through the launch's `onClose`, then
 * `RawOutputFailed` from its exit: the client has exited, so the
 * directory is removed (task review 3, F4; gate mxgn2izy-fbgl2w, F3).
 */
const closedThenRawFailed = (user: ScratchUser) => (harness: Harness) =>
  Effect.gen(function* () {
    const launch = yield* user.ready(harness)
    harness.client.enqueue(launch.script)
    const failed = new RawOutputFailed({ rawPath: "/raw", reason: "full" })
    const observed = observingStarts(launch.context, launch.scratch)
    const closing = closedThenFailing(
      observed.context.capabilities.startClient,
      failed,
    )
    const context = startingWith(observed.context, closing.starter)
    const exit = yield* Effect.exit(launch.run(context))
    expect(exit).toEqual(Exit.fail(failed))
    expect(closing.steps).toEqual(closeThenFailSteps)
    madeAtStart(user, observed.seen)
    expect(temporaryDirectories(launch.scratch)).toEqual([])
    expect(leftUnderRemoved(launch.scratch)).toEqual([])
    expect(harness.warned).toEqual([])
  })

/**
 * The close reported, then the exit interrupted, which the watch leaves
 * as it was: the directory is still removed, with no warning, only if
 * the close report cleared the watch (CF3, M9b).
 */
const closedThenInterruptedRemoves =
  (user: ScratchUser) => (harness: Harness) =>
    Effect.gen(function* () {
      const launch = yield* user.ready(harness)
      harness.client.enqueue(launch.script)
      const observed = observingStarts(launch.context, launch.scratch)
      const closing = closedThenInterrupted(
        observed.context.capabilities.startClient,
      )
      const context = startingWith(observed.context, closing.starter)
      const exit = yield* Effect.exit(launch.run(context))
      expect(Exit.hasInterrupts(exit)).toBe(true)
      expect(closing.steps).toEqual(closeThenInterruptSteps)
      madeAtStart(user, observed.seen)
      expect(temporaryDirectories(launch.scratch)).toEqual([])
      expect(leftUnderRemoved(launch.scratch)).toEqual([])
      expect(harness.warned).toEqual([])
    })

/**
 * A client held live in the wait, the command's fiber interrupted: the
 * command returns, the directory stays, named once on stderr, and it was
 * there while the client ran.
 */
const interruptedInWait = (user: ScratchUser) => (harness: Harness) =>
  Effect.gen(function* () {
    const launch = yield* user.ready(harness)
    harness.client.enqueue(launch.script)
    const started = yield* Deferred.make<ClientLaunch>()
    const held = changedRun(launch.context, heldLive)
    const context = startingWith(launch.context, (given) =>
      Effect.tap(held(given), () => Deferred.succeed(started, given)),
    )
    const fiber = yield* Effect.forkChild(launch.run(context))
    const given = yield* Deferred.await(started)
    const [made = ""] = temporaryDirectories(launch.scratch)
    expect(temporaryDirectories(launch.scratch)).toHaveLength(1)
    expect(existsSync(made)).toBe(true)
    yield* Fiber.interrupt(fiber)
    expect(temporaryDirectories(launch.scratch)).toEqual([made])
    expect(existsSync(made)).toBe(true)
    expect(harness.warned).toEqual([leftWarning(made)])
    expectSeenBy(user, given.env.TMPDIR, made)
  })

describe.each(scratchUsers)(
  "the temporary directory of $name (ruling 2)",
  (user) => {
    it.effect(
      "is gone after a clean run",
      () => withHarness(user.options, cleanRun(user)),
      repositoryHarnessMillis,
    )
    it.effect(
      "is gone after the client fails to start",
      () => withHarness(user.options, startFails(user)),
      repositoryHarnessMillis,
    )
    it.effect(
      "is gone after the close is observed and RawOutputFailed follows",
      () => withHarness(user.options, closedThenRawFailed(user)),
      repositoryHarnessMillis,
    )
    it.effect(
      "is gone when the close is reported and the exit is interrupted",
      () => withHarness(user.options, closedThenInterruptedRemoves(user)),
      repositoryHarnessMillis,
    )
    it.effect(
      "is left, named once, when interrupted while the client runs",
      () => withHarness(user.options, interruptedInWait(user)),
      repositoryHarnessMillis,
    )
  },
)
