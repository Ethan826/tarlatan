// Dogfood-33 ruling 2 (owner, F4; task review 2, F1; task review 3, F4),
// the lifecycle cases review mxgfsym9-ay60gw (F1, F4) found missing, for
// a Codex review, the Codex editor and Claude editing with test commands:
// the temporary directory is gone, and not under `removed/`, with no
// warning, after a client that ends in a non-success outcome and after
// the recording after the exit fails (for the editors, after a
// preparation step fails once it is made, see
// review-tmpdir-profile-fails.test.ts). With the client held live and
// the interruption made once the command awaits the client's exit
// itself (the latch is in `exit`), the directory is left, named once,
// and the client saw it. Once the Runtime reports the client's close
// (`onClose`), the client has exited whatever follows: a failed
// `Launched` append, or an interruption while the start-time listing
// still runs, removes the directory with no warning, though nothing
// awaited `exit` (F1).
// Each case that expects the directory gone after a client started also
// shows it existed as the client started, and the client's `TMPDIR` is
// exactly the directory for the Codex review and the Codex editor (review
// W1; mxggs2d8-338ifr R1).
// Counterexamples: removal on the success path only; removal while the
// client may run; the close counted only once `running.exit` is awaited.
// New behavior; at the base (fe5c0d1) a Codex review makes no directory,
// and the editors remove theirs on success only.
import { describe, expect, it } from "@effect/vitest"
import {
  Array as Arr,
  Deferred,
  Effect,
  Exit,
  Fiber,
  Option,
  Schema,
  Stream,
} from "effect"
import { existsSync } from "node:fs"
import { Launched, ProjectLogError } from "../../src/domain/events.ts"
import type {
  ClientLaunch,
  StartClient,
} from "../../src/runtime/client-launch.ts"
import { exitedWith } from "../fixtures/clients/fake-client.ts"
import {
  expectSeenBy,
  leftWarning,
  madeAtStart,
  observingStarts,
  removedQuietly,
  type ScratchUser,
  scratchUsers,
  startingWith,
  temporaryDirectories,
} from "./review-tmpdir-harness.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"

/** A client that exits 1: the step's outcome is not a success. */
const nonSuccess = (user: ScratchUser) => (harness: Harness) =>
  Effect.gen(function* () {
    const launch = yield* user.ready(harness)
    harness.client.enqueue({ ...launch.script, exit: exitedWith(1) })
    const observed = observingStarts(launch.context, launch.scratch)
    yield* Effect.exit(launch.run(observed.context))
    expect(harness.client.launches.length).toBeGreaterThan(0)
    madeAtStart(user, observed.seen)
    removedQuietly(harness, launch)
  })

/** The raw file's publication after the exit fails. */
const recordingFails = (user: ScratchUser) => (harness: Harness) =>
  Effect.gen(function* () {
    const launch = yield* user.ready(harness)
    harness.client.enqueue(launch.script)
    harness.inject.publishFails = Option.some((path) =>
      path.endsWith(".raw.jsonl"),
    )
    const observed = observingStarts(launch.context, launch.scratch)
    const exit = yield* Effect.exit(launch.run(observed.context))
    expect(Exit.isFailure(exit)).toBe(true)
    expect(Option.isNone(harness.inject.publishFails)).toBe(true)
    madeAtStart(user, observed.seen)
    removedQuietly(harness, launch)
  })

/**
 * `start` with the running client's `exit` replaced: it signals `waiting`
 * with the launch when the command awaits it, then never completes.
 */
const heldAtWait =
  (start: StartClient, waiting: Deferred.Deferred<ClientLaunch>): StartClient =>
  (given) =>
    Effect.map(start(given), (running) => ({
      ...running,
      exit: Effect.andThen(Deferred.succeed(waiting, given), Effect.never),
    }))

/** Interrupted while the command awaits the client's exit. */
const interruptedAtWait = (user: ScratchUser) => (harness: Harness) =>
  Effect.gen(function* () {
    const launch = yield* user.ready(harness)
    harness.client.enqueue(launch.script)
    const waiting = yield* Deferred.make<ClientLaunch>()
    const start = launch.context.capabilities.startClient
    const context = startingWith(launch.context, heldAtWait(start, waiting))
    const fiber = yield* Effect.forkChild(launch.run(context))
    const given = yield* Deferred.await(waiting)
    const [made = ""] = temporaryDirectories(launch.scratch)
    expect(temporaryDirectories(launch.scratch)).toHaveLength(1)
    expect(existsSync(made)).toBe(true)
    expect(harness.warned).toEqual([])
    yield* Fiber.interrupt(fiber)
    expect(temporaryDirectories(launch.scratch)).toEqual([made])
    expect(existsSync(made)).toBe(true)
    expect(harness.warned).toEqual([leftWarning(made)])
    expectSeenBy(user, given.env.TMPDIR, made)
  })

/**
 * `start` reporting the client's close as the Runtime does, then holding
 * the client's lines and exit forever: nothing awaits an exit that ends.
 */
const closedUnawaited =
  (start: StartClient): StartClient =>
  (given) =>
    Effect.map(start(given), (running) => {
      given.onClose?.()
      return { ...running, lines: Stream.never, exit: Effect.never }
    })

/** The close reported, then the `Launched` append fails. */
const closedThenLaunchedFails = (user: ScratchUser) => (harness: Harness) =>
  Effect.gen(function* () {
    const launch = yield* user.ready(harness)
    harness.client.enqueue(launch.script)
    const refused = new ProjectLogError({ reason: "injected" })
    harness.inject.appendFails = Option.some((events) =>
      Arr.some(events, Schema.is(Launched))
        ? Option.some(refused)
        : Option.none(),
    )
    const observed = observingStarts(launch.context, launch.scratch)
    const start = observed.context.capabilities.startClient
    const context = startingWith(observed.context, closedUnawaited(start))
    const exit = yield* Effect.exit(launch.run(context))
    expect(exit).toEqual(Exit.fail(refused))
    madeAtStart(user, observed.seen)
    removedQuietly(harness, launch)
  })

/**
 * A starter that reports the close, signals `started` with the launch,
 * then holds inside the start-time listing.
 */
const closedInListing =
  (started: Deferred.Deferred<ClientLaunch>): StartClient =>
  (given) =>
    Effect.andThen(
      Effect.sync(() => {
        given.onClose?.()
      }),
      Effect.andThen(Deferred.succeed(started, given), Effect.never),
    )

/** The close reported during the listing, then the command interrupted. */
const closedThenInterrupted = (user: ScratchUser) => (harness: Harness) =>
  Effect.gen(function* () {
    const launch = yield* user.ready(harness)
    const started = yield* Deferred.make<ClientLaunch>()
    const context = startingWith(launch.context, closedInListing(started))
    const fiber = yield* Effect.forkChild(launch.run(context))
    const given = yield* Deferred.await(started)
    expect(given.onClose).toBeDefined()
    const [made = ""] = temporaryDirectories(launch.scratch)
    expect(temporaryDirectories(launch.scratch)).toHaveLength(1)
    expectSeenBy(user, given.env.TMPDIR, made)
    yield* Fiber.interrupt(fiber)
    removedQuietly(harness, launch)
  })

describe.each(scratchUsers)(
  "the temporary directory of $name (ruling 2, review F4)",
  (user) => {
    it.effect(
      "is gone after a non-success outcome",
      () => withHarness(user.options, nonSuccess(user)),
      repositoryHarnessMillis,
    )
    it.effect(
      "is gone after the recording after the exit fails",
      () => withHarness(user.options, recordingFails(user)),
      repositoryHarnessMillis,
    )
    it.effect(
      "is left, named once, when interrupted in the wait itself",
      () => withHarness(user.options, interruptedAtWait(user)),
      repositoryHarnessMillis,
    )
  },
)

describe.each(scratchUsers)(
  "the temporary directory of $name once the close is reported (F1)",
  (user) => {
    it.effect(
      "is gone when the Launched append then fails",
      () => withHarness(user.options, closedThenLaunchedFails(user)),
      repositoryHarnessMillis,
    )
    it.effect(
      "is gone when the command is then interrupted in the listing",
      () => withHarness(user.options, closedThenInterrupted(user)),
      repositoryHarnessMillis,
    )
  },
)
