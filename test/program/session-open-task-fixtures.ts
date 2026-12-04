import { Array as Arr, Effect } from "effect"
import { openSession } from "../../src/program/session.ts"
import { type Harness } from "./session-harness.ts"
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
