// Dogfood-33 ruling 2 for a task review (task review 2, F3): its directory
// is made after the brief is published and before `TaskReviewIntended` is
// appended, named from the intended op id, so a failed creation appends and
// starts nothing; a failed intent append starts nothing and removes the
// directory; a failed `TaskReviewLaunched` append, after the start, leaves
// it with one line naming it; so does an interruption while Codex runs; a
// clean review removes it. Codex's close reported through `onClose` and
// then `RawOutputFailed` from its exit also removes it, the steps kept in
// that order (gate mxgn2izy-fbgl2w, F3); so do a close report and an
// interrupted exit, which only the report can clear (CF3). Every case that
// expects the directory gone shows it was made (as Codex's `TMPDIR` at its
// start, or the allocation's result on disk), so it fails where none is
// made (review W1). Counterexamples: appending before creation; removing
// while the client may run or on success only. Base (fe5c0d1): no directory.
import { describe, expect, it } from "@effect/vitest"
import {
  Array as Arr,
  Deferred,
  Effect,
  Exit,
  Fiber,
  Option,
  Schema,
} from "effect"
import { existsSync } from "node:fs"
import {
  ProjectLogError,
  TaskReviewIntended,
  TaskReviewLaunched,
} from "../../src/domain/events.ts"
import { TestLaunchFilesFailed } from "../../src/domain/test-commands.ts"
import { ReviewScratchFiles } from "../../src/program/review-scratch.ts"
import { taskReview } from "../../src/program/task-review.ts"
import {
  type ClientLaunch,
  RawOutputFailed,
} from "../../src/runtime/client-launch.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { countingFiles, diskReviewScratchFiles } from "./review-tmpdir-files.ts"
import {
  changedRun,
  heldLive,
  leftUnderRemoved,
  leftWarning,
  madeAtStart,
  observingStarts,
  startingWith,
  temporaryDirectories,
} from "./review-tmpdir-harness.ts"
import {
  closedThenFailing,
  closedThenInterrupted,
  closeThenFailSteps,
  closeThenInterruptSteps,
} from "./review-tmpdir-close.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"
import { reviewContext, reviewedTask } from "./task-review-fixtures.ts"

/** The harness's scratch directory. */
const scratchOf = (harness: Harness) => `${harness.dir}/scratch`

/** `task review` of the harness's task over `harness`. */
const taskReviewOf = (harness: Harness) =>
  taskReview(reviewContext(harness), {
    taskFile: harness.taskFile,
    includes: [],
  })

/** A log append that fails when it holds an event `guard` accepts. */
const failingAppend =
  (guard: (event: unknown) => boolean, refused: ProjectLogError) =>
  (events: ReadonlyArray<unknown>) =>
    Arr.some(events, guard) ? Option.some(refused) : Option.none()

/** Codex's `TMPDIR` at its start; now gone, not under `removed/` (W1). */
const madeThenGone = (
  harness: Harness,
  seen: Parameters<typeof madeAtStart>[1],
) => {
  expect(madeAtStart({ setsTmpDir: true }, seen)).toContain("/task-review.")
  expect(temporaryDirectories(scratchOf(harness))).toEqual([])
  expect(leftUnderRemoved(scratchOf(harness))).toEqual([])
  expect(harness.warned).toEqual([])
}

const cleanRemoves = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const observed = observingStarts(harness.context, scratchOf(harness))
    const observedHarness = { ...harness, context: observed.context }
    yield* reviewedTask(observedHarness, codexReviewClean)
    madeThenGone(harness, observed.seen)
  })

/**
 * Codex's close reported through the launch's `onClose`, then
 * `RawOutputFailed` from its exit: it has exited, so the directory is
 * removed (task review 3, F4; gate mxgn2izy-fbgl2w, F3).
 */
const closedThenRawFailedRemoves = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const failed = new RawOutputFailed({ rawPath: "/raw", reason: "full" })
    const observed = observingStarts(harness.context, scratchOf(harness))
    const closing = closedThenFailing(
      observed.context.capabilities.startClient,
      failed,
    )
    const context = startingWith(observed.context, closing.starter)
    const exit = yield* Effect.exit(
      reviewedTask({ ...harness, context }, codexReviewClean),
    )
    expect(exit).toEqual(Exit.fail(failed))
    expect(closing.steps).toEqual(closeThenFailSteps)
    madeThenGone(harness, observed.seen)
  })

/** Close reported, exit interrupted: removed only if the report counts. */
const closedThenInterruptedRemoves = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const observed = observingStarts(harness.context, scratchOf(harness))
    const closing = closedThenInterrupted(
      observed.context.capabilities.startClient,
    )
    const context = startingWith(observed.context, closing.starter)
    const exit = yield* Effect.exit(
      reviewedTask({ ...harness, context }, codexReviewClean),
    )
    expect(Exit.hasInterrupts(exit)).toBe(true)
    expect(closing.steps).toEqual(closeThenInterruptSteps)
    madeThenGone(harness, observed.seen)
  })

const creationAppendsNothing = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const before = yield* eventsOf(harness)
    const failed = new TestLaunchFilesFailed({
      path: "/scratch/task-review.op.",
      reason: "EACCES",
    })
    const counted = countingFiles({
      ...diskReviewScratchFiles,
      make: () => Effect.fail(failed),
    })
    const exit = yield* Effect.exit(
      Effect.provideService(
        taskReviewOf(harness),
        ReviewScratchFiles,
        counted.files,
      ),
    )
    expect(exit).toEqual(Exit.fail(failed))
    expect(counted.made).toHaveLength(1)
    expect(counted.made[0]).toContain("/task-review.")
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(harness.client.launches).toEqual([])
  })

const intentAppendRemoves = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const refused = new ProjectLogError({ reason: "injected" })
    harness.inject.appendFails = Option.some(
      failingAppend(Schema.is(TaskReviewIntended), refused),
    )
    const counted = countingFiles(diskReviewScratchFiles)
    const exit = yield* Effect.exit(
      Effect.provideService(
        taskReviewOf(harness),
        ReviewScratchFiles,
        counted.files,
      ),
    )
    expect(exit).toEqual(Exit.fail(refused))
    expect(harness.client.launches).toEqual([])
    expect(counted.allocated).toHaveLength(1)
    expect(counted.allocated[0]?.existed).toBe(true)
    expect(counted.allocated[0]?.path).toContain("/task-review.")
    expect(existsSync(counted.allocated[0]?.path ?? "")).toBe(false)
    expect(temporaryDirectories(scratchOf(harness))).toEqual([])
    expect(harness.warned).toEqual([])
  })

const launchedAppendLeaves = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    harness.client.enqueue(codexReviewClean)
    const refused = new ProjectLogError({ reason: "injected" })
    harness.inject.appendFails = Option.some(
      failingAppend(Schema.is(TaskReviewLaunched), refused),
    )
    const exit = yield* Effect.exit(taskReviewOf(harness))
    expect(exit).toEqual(Exit.fail(refused))
    expect(harness.client.launches).toHaveLength(1)
    const left = temporaryDirectories(scratchOf(harness))
    expect(left).toHaveLength(1)
    expect(harness.warned).toEqual(Arr.map(left, leftWarning))
  })

const interruptedLeaves = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    harness.client.enqueue(codexReviewClean)
    const started = yield* Deferred.make<ClientLaunch>()
    const held = changedRun(harness.context, heldLive)
    const context = {
      ...harness.context,
      capabilities: {
        ...harness.context.capabilities,
        startClient: (launch: ClientLaunch) =>
          Effect.tap(held(launch), () => Deferred.succeed(started, launch)),
      },
    }
    const fiber = yield* Effect.forkChild(taskReviewOf({ ...harness, context }))
    const launch = yield* Deferred.await(started)
    const [made = ""] = temporaryDirectories(scratchOf(harness))
    expect(launch.env.TMPDIR).toBe(made)
    yield* Fiber.interrupt(fiber)
    expect(temporaryDirectories(scratchOf(harness))).toEqual([made])
    expect(harness.warned).toEqual([leftWarning(made)])
  })

describe("a task review's temporary directory (ruling 2, F3)", () => {
  it.effect("is removed after a clean review", () =>
    withHarness({}, cleanRemoves),
  )
  it.effect("is removed after the close is reported and RawOutputFailed", () =>
    withHarness({}, closedThenRawFailedRemoves),
  )
  it.effect(
    "is removed after the close is reported and the exit interrupted",
    () => withHarness({}, closedThenInterruptedRemoves),
  )
  it.effect("is not made, and nothing appended, when creation fails", () =>
    withHarness({}, creationAppendsNothing),
  )
  it.effect("is removed, nothing started, when the intent append fails", () =>
    withHarness({}, intentAppendRemoves),
  )
  it.effect("is left, named once, when TaskReviewLaunched fails", () =>
    withHarness({}, launchedAppendLeaves),
  )
  it.effect("is left, named once, when interrupted while Codex runs", () =>
    withHarness({}, interruptedLeaves),
  )
})
