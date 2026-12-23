// What production's `task review` refuses before its context is built
// (correction 1, F1; correction 2, F2): the paths, and the rules on an
// empty log when no log exists. Apart from task-review.ts so that module
// stays within its length (dogfood-33 ruling 8).
import { Array as Arr, Effect, Option } from "effect"
import { TaskReview } from "../domain/session-commands.ts"
import { maxBriefBytes } from "../domain/task-review.ts"
import { foldSession } from "../features/session.ts"
import type { InspectPath } from "../runtime/file-presence.ts"
import { entryPresent } from "../runtime/launch-entry-identity.ts"
import { ownerChecks, requireAllowed } from "./command-start.ts"
import type { Client } from "../domain/clients.ts"
import { type TaskReviewOptions } from "./task-review-context.ts"
import { regularFile, taskFileOf } from "./task-review-paths.ts"

/** The project log's name in the state directory, as production opens it. */
const logFileName = "log.sqlite"

/**
 * Step 1 before the context is built: the task's path with the cap and each
 * include's path inspected, so a refusal creates no state (correction 1,
 * finding F1).
 */
export const inspectedPaths = (
  inspect: InspectPath,
  options: TaskReviewOptions,
) =>
  Effect.gen(function* () {
    yield* taskFileOf(inspect, options.taskFile, Option.some(maxBriefBytes))
    yield* Effect.forEach(
      options.includes,
      (path) => regularFile(inspect(path)),
      { discard: true },
    )
  })

/**
 * With nothing at the project log's path, the `TaskReview` rules on an empty
 * log, which refuse for the worktree no log records (`CommandRefused`).
 */
export const rulesOnEmptyLog = (stateDir: string, reviewer: Client) =>
  Effect.gen(function* () {
    if (yield* entryPresent(`${stateDir}/${logFileName}`)) return
    const { state } = foldSession(Arr.empty())
    yield* requireAllowed(new TaskReview(), state, {
      ...ownerChecks(false, Arr.empty()),
      provider: reviewer,
      pinMatches: true,
    })
  })
