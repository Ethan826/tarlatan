// Shared values of the "Checks on this tree" tests (dogfood-27 ruling 5):
// an entry's record with its ending, a check standing with outputs, and the
// section's text as the ruling words it, built here from its parts.
import { Option } from "effect"
import { TextEncoder } from "node:util"
import type { CheckEnding } from "../../src/domain/check-endings.ts"
import { CheckCommandRecorded } from "../../src/domain/check-events.ts"
import { OpId } from "../../src/domain/ids.ts"
import { outputTail } from "../../src/format/brief-check-tail.ts"
import { CheckedTree, type EntryShown } from "../../src/format/brief-checks.ts"
import { lenientUtf8 } from "../../src/runtime/child-output.ts"

/** The section's lead, as the owner worded it. */
export const lead =
  "Tarlatan ran these commands on a fresh export of this tree; their\n" +
  "endings are recorded, not claimed. Report each command that did not\n" +
  "exit 0 (a nonzero exit, `TimedOut`, `Signaled`, `NotStarted` or\n" +
  "`Lost`) as a finding unless a ruling covers it; `Skipped` means an\n" +
  "earlier command stopped the check."

/** The record of entry `index` named `name`, run as `argv`. */
export const entryOf = (
  index: number,
  name: string,
  argv: readonly [string, ...Array<string>],
  ending: CheckEnding,
) =>
  new CheckCommandRecorded({
    opId: OpId.make("ck-1"),
    index,
    name,
    argv,
    ending,
    durationMs: 1200 + index,
    outputFile: Option.some(`/state/checks/ck-1/${name}.out`),
    outputDigest: Option.none(),
  })

/** An entry with the tail of `output`'s bytes as its output. */
export const withOutput = (
  entry: CheckCommandRecorded,
  output: string | Uint8Array,
): EntryShown => ({
  entry,
  output: Option.some(
    outputTail(
      typeof output === "string" ? new TextEncoder().encode(output) : output,
    ),
  ),
})

/** A check standing with `entries`, shown with the lenient decoder. */
export const standing = (entries: ReadonlyArray<EntryShown>) =>
  Option.some(new CheckedTree({ entries, utf8: lenientUtf8 }))

/** The lines of one entry's head as the section shows it. */
export const head = (
  index: number,
  name: string,
  argv: string,
  ending: string,
) =>
  `Command: "${name}"\nArgv: ${argv}\nEnding: ${ending}\n` +
  `Duration: ${String(1200 + index)} ms`

/** The section with `entries`, each already rendered. */
export const sectionOf = (...entries: ReadonlyArray<string>) =>
  ["## Checks on this tree", lead, ...entries].join("\n\n")
