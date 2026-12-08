// Shared steps of the brief's and the output files' Program tests
// (dogfood-27 rulings 5 and 6): a stand-in run that writes its output to
// the descriptor the check holds, `tl check` with it, the entries the log
// recorded, and state files whose reads of each path are counted.
import { Array as Arr, Effect, Option, Schema } from "effect"
import { writeSync } from "node:fs"
import { TextEncoder } from "node:util"
import { CheckCommandRecorded } from "../../src/domain/check-events.ts"
import { CommandExited, RunEnded } from "../../src/domain/test-holder.ts"
import type { RunEntry } from "../../src/program/check-context.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import { checkContextOf, checked } from "./check-harness.ts"
import { gateChecks } from "./check-gate-steps.ts"
import { eventsWhere } from "./handoff-steps.ts"
import { type Harness } from "./session-harness-types.ts"

/** `output` as bytes, UTF-8 for text. */
const bytesOf = (output: string | Uint8Array) =>
  typeof output === "string" ? new TextEncoder().encode(output) : output

/** A stand-in run that writes `output` to the check's file and exits 0. */
export const printing =
  (output: string | Uint8Array): RunEntry =>
  (run) =>
    Effect.sync(() => {
      const bytes = bytesOf(output)
      writeSync(run.outputDescriptor, bytes, 0, bytes.byteLength)
      return new RunEnded({
        end: new CommandExited({ code: 0 }),
        limitSignalFirst: false,
        elapsedMillis: 7,
      })
    })

/** `tl check` over `harness` with every entry printing `output`. */
export const checkPrinting = (harness: Harness, output: string | Uint8Array) =>
  checked(
    checkContextOf(harness, Option.some(gateChecks), {
      runEntry: printing(output),
    }),
  )

/** The last entry record in the log with an output file, and the file. */
export const lastOutput = (harness: Harness) =>
  Effect.flatMap(
    eventsWhere(harness, Schema.is(CheckCommandRecorded)),
    (entries) =>
      Effect.fromOption(
        Arr.findLast(entries, (entry) => Option.isSome(entry.outputFile)),
      ),
  )

/** The path of a recorded entry's output file. */
export const outputPath = (entry: CheckCommandRecorded) =>
  Option.getOrElse(entry.outputFile, () => "")

/**
 * `context` counting in `reads` each path read through its state files'
 * `readIfPresent` or through `readRegularFile`, the check outputs' read
 * (finding F1 of review mxey853a-cf34g0).
 */
export const countingReads = (
  context: SessionContext,
  reads: Map<string, number>,
): SessionContext => {
  const counted = (path: string) =>
    Effect.sync(() => {
      reads.set(path, (reads.get(path) ?? 0) + 1)
    })
  const { stateFiles, readRegularFile } = context.capabilities
  return {
    ...context,
    capabilities: {
      ...context.capabilities,
      stateFiles: {
        ...stateFiles,
        readIfPresent: (path) =>
          Effect.andThen(counted(path), stateFiles.readIfPresent(path)),
      },
      readRegularFile: (path) =>
        Effect.andThen(counted(path), readRegularFile(path)),
    },
  }
}
