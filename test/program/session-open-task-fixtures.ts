// Shared steps of the `session open` task tests: the events batches and an open
// over a given task.
// Split from session-open-task.test.ts; its full header is in
// session-open-task-rulings.test.ts.
import { Array as Arr, Effect } from "effect"
import { openSession } from "../../src/program/session-open.ts"
import { type Harness } from "./session-harness-types.ts"
import { tranche } from "./session-steps.ts"

/** The tags of the log batches the command appended, in order. */
export const batches = (harness: Harness) =>
  Arr.filter(harness.trace, (entry) => entry.kind === "log")

/** Opens a session on `taskFile`, forgetting the trace before it. */
export const openOn = (harness: Harness, taskFile: string = harness.taskFile) =>
  Effect.suspend(() => {
    harness.trace.length = 0
    return openSession(harness.context, { tranche, taskFile })
  })
