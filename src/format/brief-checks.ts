// The review brief's "Checks on this tree" (shared session record design,
// section 6; dogfood-27 ruling 5): the completed check or the waiver that
// stands on the reviewed tree. For a check, a lead that the endings are
// recorded, not claimed, then each entry with its name, its argv as
// recorded (not as configured now), its ending and duration, and the tail
// of its output (brief-check-tail.ts), decoded leniently with each NUL as
// U+FFFD (a NUL cannot pass in an argument) and fenced longer than any run
// of backticks in it. Program reads each output file once, checks its
// digest and passes its tail alone; Format reads no file. Replacement can
// make the shown tail longer than `tailMaxBytes`; the brief's budget bounds
// the whole (brief-budget.ts).
import { Array as Arr, Data, Formatter, Match, Option, String } from "effect"
import type { CheckEnding } from "../domain/check-endings.ts"
import type {
  CheckCommandRecorded,
  CheckWaived,
} from "../domain/check-events.ts"
import type { OutputTail } from "./brief-check-tail.ts"
import { lineBreak, paragraphBreak, section } from "./brief-layout.ts"
import { fenceLength } from "./brief-patch.ts"

/** Text decoded leniently: each invalid sequence becomes U+FFFD. */
export type LenientUtf8 = (bytes: Uint8Array) => string

/**
 * One entry of a check with its output's tail (`outputTail`, chosen from
 * the file's bytes once Program has checked their digest), none when it
 * has none. Only the tail is kept, never the whole file (correction
 * finding F3).
 */
export interface EntryShown {
  readonly entry: CheckCommandRecorded
  readonly output: Option.Option<OutputTail>
}

/**
 * A completed check stands on the tree: its entries in order, and the
 * lenient decoder the tails are shown with.
 */
export class CheckedTree extends Data.TaggedClass("CheckedTree")<{
  readonly entries: ReadonlyArray<EntryShown>
  readonly utf8: LenientUtf8
}> {}

/** The owner's waiver stands on the tree. */
export class WaivedTree extends Data.TaggedClass("WaivedTree")<{
  readonly waived: CheckWaived
}> {}

/** What stands on the reviewed tree; see the members. */
export type ChecksOnTree = CheckedTree | WaivedTree

/** The section's heading. */
const heading = "Checks on this tree"

/** The lead before a check's entries (dogfood-27 ruling 5, owner's words). */
export const checkLead = String.ReducerConcat.combineAll([
  "Tarlatan ran these commands on a fresh export of this tree; their\n",
  "endings are recorded, not claimed. Report each command that did not\n",
  "exit 0 (a nonzero exit, `TimedOut`, `Signaled`, `NotStarted` or\n",
  "`Lost`) as a finding unless a ruling covers it; `Skipped` means an\n",
  "earlier command stopped the check.",
])

/** The line a waiver is shown with (dogfood-27 ruling 5, owner's words). */
export const waiverLine = "The owner waived the check of this tree."

/** The line above a tail whose start was cut. */
export const omittedLine = "(earlier output omitted)"

/** What an empty output shows. */
export const noOutputLine = "(no output)"

/** The NUL character, which a tail never holds. */
const nul = "\u0000"

/** The replacement character, U+FFFD, shown in place of a NUL. */
const replacement = "�"

/** The backtick a fence is made of. */
const backtick = "`"

/**
 * The section for what stands on the reviewed tree: none when nothing
 * does, so a brief without a standing check or waiver is as before.
 */
export const checksSection = (
  checks: Option.Option<ChecksOnTree>,
): ReadonlyArray<string> =>
  Option.match(checks, {
    onNone: () => Arr.empty(),
    onSome: (standing) => [section(heading, sectionBody(standing))],
  })

/** The ending as the brief names it: its tag, with its detail. */
export const endingText = (ending: CheckEnding): string =>
  Match.valueTags(ending, {
    Exited: (exited) => `Exited(${Formatter.formatJson(exited.code)})`,
    TimedOut: () => "TimedOut",
    Signaled: (signaled) => `Signaled(${jsonOf(signaled.signal)})`,
    NotStarted: (start) => `NotStarted(${jsonOf(start.reason)})`,
    Skipped: () => "Skipped",
    Lost: (lost) => `Lost(${jsonOf(lost.reason)})`,
  })

/**
 * Whether the brief shows an entry's output: every ending but `Skipped`
 * and `NotStarted`, which show the ending alone. Program reads only the
 * output files shown.
 */
export const showsOutput = (ending: CheckEnding): boolean =>
  Match.valueTags(ending, {
    Exited: () => true,
    TimedOut: () => true,
    Signaled: () => true,
    NotStarted: () => false,
    Skipped: () => false,
    Lost: () => true,
  })

/** The body of the section: a check's entries, or the waiver and its note. */
const sectionBody = (standing: ChecksOnTree): string =>
  Match.valueTags(standing, {
    CheckedTree: (checked) =>
      Arr.join(
        [checkLead, ...Arr.map(checked.entries, entryText(checked.utf8))],
        paragraphBreak,
      ),
    WaivedTree: (waiver) =>
      `${waiverLine}${paragraphBreak}Note: ${waiver.waived.note}`,
  })

/**
 * One entry: its name, argv as recorded, ending and duration, then, for
 * an entry with an output that was neither skipped nor not started, its
 * tail.
 */
const entryText =
  (utf8: LenientUtf8) =>
  (shown: EntryShown): string =>
    Arr.join(
      [entryLines(shown.entry), ...outputParagraphs(shown, utf8)],
      paragraphBreak,
    )

/** An entry's name, argv, ending and duration, one per line. */
const entryLines = (entry: CheckCommandRecorded): string =>
  Arr.join(
    [
      `Command: ${jsonOf(entry.name)}`,
      `Argv: ${Formatter.formatJson(entry.argv)}`,
      `Ending: ${endingText(entry.ending)}`,
      `Duration: ${Formatter.formatJson(entry.durationMs)} ms`,
    ],
    lineBreak,
  )

/**
 * An entry's output: none for `Skipped` and `NotStarted` or with no output
 * file; `(no output)` for an empty one; else its tail, fenced, under
 * {@link omittedLine} when cut.
 */
const outputParagraphs = (
  shown: EntryShown,
  utf8: LenientUtf8,
): ReadonlyArray<string> =>
  showsOutput(shown.entry.ending)
    ? Option.match(shown.output, {
        onNone: () => Arr.empty(),
        onSome: (tail) => shownOutput(tail, utf8),
      })
    : Arr.empty()

/**
 * The paragraphs of a non-empty output's tail, or `(no output)` for an
 * empty output (a tail is empty only when the whole output is).
 */
const shownOutput = (
  tail: OutputTail,
  utf8: LenientUtf8,
): ReadonlyArray<string> =>
  tail.bytes.byteLength === 0
    ? [`Output: ${noOutputLine}`]
    : [
        "Output:",
        ...(tail.cut ? [omittedLine] : Arr.empty()),
        fenced(String.replaceAll(nul, replacement)(utf8(tail.bytes))),
      ]

/** `text` in a fence longer than any run of backticks in it. */
const fenced = (text: string): string => {
  const fence = String.repeat(fenceLength(text))(backtick)
  const body = String.endsWith(lineBreak)(text) ? text : `${text}${lineBreak}`
  return `${fence}text${lineBreak}${body}${fence}`
}

/** A string as a JSON string. */
const jsonOf = (text: string): string => Formatter.formatJson(text)
