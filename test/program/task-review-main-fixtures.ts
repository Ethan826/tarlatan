// Shared steps of the `task review` tests: a digest, the task text, an include
// and the last record.
// Split from task-review.test.ts; its full header is in
// task-review-published.test.ts.
import { Array as Arr, Effect, Schema } from "effect"
import { readFileSync, writeFileSync } from "node:fs"
import { TaskReviewRecorded } from "../../src/domain/events.ts"
import { Sha256 } from "../../src/domain/session.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import { eventsOf } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"

/** The digest of `path`'s bytes now. */
export const digestOf = (path: string) =>
  Sha256.make(sha256Of(readFileSync(path)))

/** The task file's text the harness writes. */
export const taskText = "Add a greeting.\n"

/** Writes an include file beside the task and returns its path. */
export const includeIn = (harness: Harness, name: string, text: string) => {
  const path = `${harness.dir}/${name}`
  writeFileSync(path, text)
  return path
}

/** The last task review record in the log. */
export const lastRecord = (harness: Harness) =>
  Effect.flatMap(eventsOf(harness), (events) =>
    Effect.fromOption(Arr.findLast(events, Schema.is(TaskReviewRecorded))),
  )
