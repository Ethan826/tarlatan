// Dogfood-33 ruling 2 for a spawn that throws (gate mxgn2izy-fbgl2w, F1):
// the client never started, so the launch's temporary directory is
// removed, not left, and nothing is warned. Each launch runs over the
// production starter (`startClientSpawning` with the local raw file) whose
// spawn throws as Bun 1.4.5's does for a NUL in argv: a Codex session
// review, the Codex editor, Claude editing with test commands and a task
// review. Each shows the directory existed as the start was asked for, so
// it fails where none is made, and the start failing with
// `ClientStartFailed`, not a defect. Counterexample: the throw escaping as
// a defect, which leaves the watch at "may run" and the directory behind
// with a warning. New behavior; at the base (fe5c0d1) a Codex review makes
// no directory and the throw is a defect.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Option, Schema } from "effect"
import { ClientStartFailed } from "../../src/domain/process.ts"
import { startTimeOf } from "../../src/format/ps.ts"
import { taskReview } from "../../src/program/task-review.ts"
import { localRawFile } from "../../src/runtime/raw-output.ts"
import { startClientSpawning } from "../../src/runtime/spawn.ts"
import { noListing } from "../runtime/client-start.ts"
import { thrownReason, throwingSpawn } from "../runtime/spawn-throwing.ts"
import {
  leftUnderRemoved,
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
import { opened } from "./session-steps.ts"
import { reviewContext } from "./task-review-fixtures.ts"

/** The production starter over a spawn that throws before any child. */
const throwingStarter = startClientSpawning(localRawFile, throwingSpawn)(
  noListing,
  startTimeOf,
)

/** Asserts `exit` failed with the spawn's `ClientStartFailed`, no defect. */
const failedToStart = (exit: Exit.Exit<unknown, unknown>) => {
  expect(Exit.hasDies(exit)).toBe(false)
  const failure = Option.filter(
    Exit.findErrorOption(exit),
    Schema.is(ClientStartFailed),
  )
  expect(thrownReason).not.toBe("")
  expect(Option.map(failure, (failed) => failed.reason)).toEqual(
    Option.some(thrownReason),
  )
}

const sessionLaunch = (user: ScratchUser) => (harness: Harness) =>
  Effect.gen(function* () {
    const launch = yield* user.ready(harness)
    const observed = observingStarts(
      startingWith(launch.context, throwingStarter),
      launch.scratch,
    )
    const exit = yield* Effect.exit(launch.run(observed.context))
    failedToStart(exit)
    madeAtStart(user, observed.seen)
    removedQuietly(harness, launch)
  })

const taskReviewLaunch = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const scratch = `${harness.dir}/scratch`
    const observed = observingStarts(
      startingWith(harness.context, throwingStarter),
      scratch,
    )
    const exit = yield* Effect.exit(
      taskReview(reviewContext({ ...harness, context: observed.context }), {
        taskFile: harness.taskFile,
        includes: [],
      }),
    )
    failedToStart(exit)
    const made = madeAtStart({ setsTmpDir: true }, observed.seen)
    expect(made).toContain("/task-review.")
    expect(temporaryDirectories(scratch)).toEqual([])
    expect(leftUnderRemoved(scratch)).toEqual([])
    expect(harness.warned).toEqual([])
  })

describe.each(scratchUsers)(
  "the temporary directory of $name when spawn throws (F1)",
  (user) => {
    it.effect(
      "is removed, nothing warned",
      () => withHarness(user.options, sessionLaunch(user)),
      repositoryHarnessMillis,
    )
  },
)

describe("a task review's temporary directory when spawn throws (F1)", () => {
  it.effect("is removed, nothing warned", () =>
    withHarness({}, taskReviewLaunch),
  )
})
