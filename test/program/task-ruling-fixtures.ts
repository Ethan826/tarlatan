// Test helper: `task ruling add` through the Program over the session
// harness (dogfood-18 owner ruling 1): its context over the harness's log
// and lock with the production path inspection or an injected one, one
// add with defaults, the assertion that a refusal appended nothing, and
// recorded task reviews of a path seeded into the log.
import { expect } from "@effect/vitest"
import { Effect, Exit, Option } from "effect"
import { readFileSync, realpathSync } from "node:fs"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { ChangesRequested } from "../../src/domain/outcomes.ts"
import { Sha256 } from "../../src/domain/session.ts"
import {
  addTaskRuling,
  type TaskRulingContext,
  type TaskRulingOptions,
} from "../../src/program/task-ruling.ts"
import {
  type InspectPath,
  inspectPath,
} from "../../src/runtime/file-presence.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import { intent, record } from "../features/task-ruling-fixtures.ts"
import { eventsOf } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { append, failsWith } from "./session-steps.ts"

/**
 * `task ruling add`'s context over `harness`'s log and lock, the path read by
 * `inspect`.
 */
export const rulingContext = (
  harness: Harness,
  inspect: InspectPath = inspectPath,
): TaskRulingContext => ({
  capabilities: {
    log: harness.context.capabilities.log,
    lock: harness.context.capabilities.lock,
    inspectPath: inspect,
  },
})

/**
 * Adds a ruling on the harness's task, with `options` over the defaults: text
 * `Rule.`, no supersedes, no settles.
 */
export const ruled = (
  harness: Harness,
  options: Partial<TaskRulingOptions> = {},
  inspect: InspectPath = inspectPath,
) =>
  addTaskRuling(rulingContext(harness, inspect), {
    taskFile: harness.taskFile,
    text: "Rule.",
    supersedes: Option.none(),
    settles: [],
    ...options,
  })

/** The resolved path of a file that exists. */
export const resolved = (path: string) => realpathSync(path)

/** The SHA-256 of the file at `path` now. */
export const digestNow = (path: string) =>
  Sha256.make(sha256Of(readFileSync(path)))

/**
 * Asserts that `run` fails with an error `guard` accepts and leaves the log as
 * it was.
 */
export const refusedUnchanged = (
  harness: Harness,
  run: Effect.Effect<unknown, unknown>,
  guard: (error: unknown) => boolean,
) =>
  Effect.gen(function* () {
    const before = yield* eventsOf(harness)
    const exit = yield* Effect.exit(run)
    expect(Exit.isFailure(exit)).toBe(true)
    failsWith(exit, guard)
    expect(yield* eventsOf(harness)).toEqual(before)
  })

/**
 * Appends a complete task review `op` of `path` at `digest` asking for changes
 * with findings `ids`.
 */
export const seededReview = (
  harness: Harness,
  op: string,
  path: string,
  digest: Sha256,
  ids: ReadonlyArray<string>,
) =>
  append(harness, [
    intent({ op, path, digest }),
    record(op, new ChangesRequested(), Option.some(ids)),
  ] satisfies ReadonlyArray<ProjectEvent>)
