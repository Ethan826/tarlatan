// Test helper: what the task review's Program tests share (dogfood-17): the
// task review's context over the session harness with the production path
// inspection, `task status`'s context over the same reads, the files a
// review leaves in the state directory, the task review's events in the
// log, and the assertion that a review was refused before it published,
// appended or launched anything.
import { expect } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Schema, String as Str } from "effect"
import { readdirSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import {
  TaskReviewIntended,
  TaskReviewLaunched,
  TaskReviewRecorded,
  Waived,
  WorktreeClean,
} from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { WaiverId } from "../../src/domain/ids.ts"
import { taskReview } from "../../src/program/task-review.ts"
import type * as taskContext from "../../src/program/task-review-context.ts"
import type { TaskStatusContext } from "../../src/program/task-status.ts"
import {
  type ReadUncommitted,
  readUncommittedWith,
} from "../../src/program/worktree-uncommitted.ts"
import { inspectPath } from "../../src/runtime/file-presence.ts"
import { startGit, startGitBytes } from "../../src/runtime/git.ts"
import { readRegularFile } from "../../src/runtime/regular-file-read.ts"
import { readWorktreeEntry } from "../../src/program/worktree-entries.ts"
import { emptyHome } from "../runtime/git-repo.ts"
import type { ClientScript } from "../fixtures/clients/fake-client.ts"
import { eventsOf } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { append, failsWith } from "./session-steps.ts"

/**
 * A reading of the worktree that runs no git and finds it clean: the
 * harness's worktree is made up unless a test asks for a real repository,
 * where a test passes {@link realUncommitted} instead.
 */
export const cleanWorktree: ReadUncommitted = () =>
  Effect.succeed(new WorktreeClean())

/**
 * The production reading of what the worktree holds beyond HEAD, run with the
 * test's empty git home.
 */
export const realUncommitted: ReadUncommitted = readUncommittedWith(
  startGit,
  startGitBytes,
  readWorktreeEntry,
)(emptyHome)

/**
 * The task review's context over `harness`: its capabilities and settings,
 * the production `inspectPath`, and `readUncommitted`, a clean worktree by
 * default.
 */
export const reviewContext = (
  harness: Harness,
  readUncommitted: ReadUncommitted = cleanWorktree,
): taskContext.TaskReviewContext => ({
  capabilities: {
    ...harness.context.capabilities,
    inspectPath,
    readUncommitted,
  },
  settings: harness.context.settings,
})

/**
 * `task status`'s context over `harness`'s log, with the production
 * `readRegularFile` and `inspectPath`.
 */
export const statusContext = (harness: Harness): TaskStatusContext => ({
  capabilities: {
    log: harness.context.capabilities.log,
    readRegularFile,
    inspectPath,
  },
})

/**
 * Runs `task review` on `taskFile` with `includes`, Codex playing `script`, the
 * worktree read by `readUncommitted`.
 */
export const reviewedTask = (
  harness: Harness,
  script: ClientScript,
  taskFile: string = harness.taskFile,
  includes: ReadonlyArray<string> = [],
  readUncommitted: ReadUncommitted = cleanWorktree,
) =>
  Effect.suspend(() => {
    harness.client.enqueue(script)
    return taskReview(reviewContext(harness, readUncommitted), {
      taskFile,
      includes,
    })
  })

/** The names of the files a task review published in the state directory. */
export const taskReviewFileNames = (harness: Harness): ReadonlyArray<string> =>
  Arr.filter(readdirSync(harness.dir), Str.startsWith("task-review."))

/** Whether `event` is one of the task review's three events. */
const isTaskReviewEvent = (event: ProjectEvent) =>
  Schema.is(TaskReviewIntended)(event) ||
  Schema.is(TaskReviewLaunched)(event) ||
  Schema.is(TaskReviewRecorded)(event)

/** The task review events in the log, in order. */
export const taskReviewEvents = (harness: Harness) =>
  Effect.map(eventsOf(harness), Arr.filter(isTaskReviewEvent))

/**
 * Asserts that `run` fails with an error `guard` accepts and leaves the
 * log, the state directory's task review files and the trace's
 * publications as they were, a Codex waiver armed before it included,
 * and launches nothing.
 */
export const refusedBefore = (
  harness: Harness,
  run: Effect.Effect<unknown, unknown>,
  guard: (error: unknown) => boolean,
) =>
  Effect.gen(function* () {
    yield* append(harness, [
      new Waived({
        provider: Clients.Codex,
        waiverId: WaiverId.make("w-armed"),
      }),
    ])
    const before = yield* eventsOf(harness)
    const exit = yield* Effect.exit(run)
    expect(Exit.isFailure(exit)).toBe(true)
    failsWith(exit, guard)
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(taskReviewFileNames(harness)).toEqual([])
    expect(
      Arr.filter(
        harness.trace,
        (entry) => entry.kind === "publish" || entry.kind === "log",
      ),
    ).toEqual([])
    expect(harness.client.launches).toEqual([])
  })
