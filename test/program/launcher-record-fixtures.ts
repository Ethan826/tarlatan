// What the launcher record's tests share (dogfood-21 owner rulings 3 and
// 4): a fake UTC listing that records each call with the trace's length
// then, `implement` over it, and where an event landed in the trace.
import { Effect, Schema } from "effect"
import { type ListingZone, UtcZone } from "../../src/domain/launcher.ts"
import type { ProcessReadFailed } from "../../src/domain/process.ts"
import { implement } from "../../src/program/implement.ts"
import type { ReadProcesses } from "../../src/runtime/processes.ts"
import { launcherPid } from "./session-harness-constants.ts"
import { type Harness } from "./session-harness-types.ts"

/** What the fake listing answers. */
export type Answer = Effect.Effect<string, ProcessReadFailed>

/** One call of the fake listing: its zone and the trace's length then. */
export interface ListingCall {
  readonly zone: ListingZone
  readonly traceLength: number
}

export const header = "  PID  PGID STAT STARTED                      COMMAND\n"

/** A UTC listing row for `pid` started at `start`. */
export const rowOf = (pid: number, start: string) =>
  `${String(pid).padStart(5)} ${String(pid).padStart(5)} S    ${start}` +
  "     /bin/tl implement\n"

/** The launcher listed with its start, 1,796,289,302 in epoch seconds. */
export const listed = header + rowOf(launcherPid, "Thu Dec  3 09:15:02 2026")

/** A listing that records each call and answers with `answer`. */
export const recording = (
  harness: Harness,
  calls: Array<ListingCall>,
  answer: Answer,
): ReadProcesses => {
  return (zone) => {
    calls.push({ zone, traceLength: harness.trace.length })
    return answer
  }
}

/** Whether a listing call asked for UTC. */
export const inUtc = (call: ListingCall) => Schema.is(UtcZone)(call.zone)

/** `implement` with the listing replaced by `readProcesses`. */
export const implementWith = (harness: Harness, readProcesses: ReadProcesses) =>
  implement(
    {
      ...harness.context,
      capabilities: { ...harness.context.capabilities, readProcesses },
    },
    { waive: false },
  )

/** The trace index of the log append holding an event `is` accepts. */
export const appendIndex = (
  harness: Harness,
  is: (event: unknown) => boolean,
) =>
  harness.trace.findIndex(
    (entry) => entry.kind === "log" && entry.items.some(is),
  )

/** The events of the trace entry at `index`. */
export const itemsAt = (harness: Harness, index: number) =>
  harness.trace[index]?.items ?? []
