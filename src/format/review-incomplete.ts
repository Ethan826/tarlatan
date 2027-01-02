// A reviewer's own word that it stopped before its review was done
// (roadmap, "An incomplete review recorded as passing"; dogfood-26 ruling
// 11, owner confirmed; owner ruling R1): `Review incomplete: <reason>` at
// the start of a line of its final message, outside any code block. The
// brief asks for it directly before the final JSON block; it is read
// wherever it stands outside code, so a misplaced marker still keeps a
// stopped review from reading as a pass. A marker inside a fenced or
// indented code block is not one.
//
// Since 0.3.19 Markdown and signs may stand before the marker and around
// it: bold, italics, a list item, a checkbox, a heading, a quote, a table
// cell, an emoji, or backticks around the marker and its reason together.
// Two agents wrote it in bold, and their unfinished work was recorded as
// finished. In doubt a step counts as incomplete: a false "incomplete"
// costs a look, a false "finished" costs the work. A marker outside quotes
// still gives the reason when a quoted one follows it. Blind spots: a
// marker in a code block, one in the middle of a sentence, one whose words
// alone are in backticks, one with no reason on its line, and other words
// for it.
//
// Which lines are code is CommonMark's rule, so a published parser decides
// it (C1 of dogfood-27; docs/dependency-intake.md): markdown-it 14.3.3 in
// its `commonmark` preset parses the message, and every line its `fence`
// and `code_block` tokens cover is set aside, in containers (list items,
// quotes) too. What counts as the marker stays tarlatan's rule: the
// trimmed line matches a marker pattern. The line ends are normalized as
// markdown-it normalizes them, so its line numbers name the same lines.
// Dogfood-45 uses the same scan with `Work incomplete:` for editing
// handoffs.
import MarkdownIt from "markdown-it"
import { Array as Arr, Option, Order, Record, String, Struct } from "effect"

/** A range of lines a token covers: from its first to before its end. */
export type LineRange = readonly [number, number]

/** One block token as the scan reads it: its type and the lines it covers. */
interface BlockToken {
  readonly type: string
  readonly map: LineRange | null
}

/** The marker words for reviews and editing handoffs (dogfood-45). */
type Marker = "Review" | "Work"

/** The block tokens whose lines hold no marker: fenced and indented code. */
const codeTypes: ReadonlyArray<string> = ["fence", "code_block"]

/** The same, and a quote, from its opening token. */
const codeAndQuoteTypes: ReadonlyArray<string> = Arr.append(
  codeTypes,
  "blockquote_open",
)

/**
 * What may stand before the marker on its line: signs and spaces, a list
 * number (`1.`, `1)`), and a ticked checkbox (`[x]`). Letters, other
 * numbers, backticks and quotation marks may not, so a line that begins by
 * naming the marker is none.
 */
const lead = /(?:[^\p{L}\p{N}`"'\u2018\u2019\u201c\u201d]|\d+[.)]|\[[xX]\])*/u
  .source

/** The colon and the reason, with emphasis signs around the colon. */
const plainRest = /[*_~\s]*:(?![*_~\s]*$)[*_~]*\s*(?<reason>\S.*)/u.source

/** In backticks: the colon and the reason, and then no more words. */
const codeRest = /:\s*(?<reason>[^`]*[^`\s])\s*`+[^\p{L}\p{N}]*$/u.source

/** A carriage return, alone or before a newline: a line end to markdown-it. */
const carriageReturn = /\r\n?/gu

/** The line end every line end is normalized to. */
const lineEnd = "\n"

/** The parser, in CommonMark's preset. */
const parser = new MarkdownIt("commonmark")

/**
 * The reason of the last marker in `message` outside code; none when it
 * holds no such line.
 */
export const incompleteReason = (message: string): Option.Option<string> =>
  scanIncomplete(message, "Review")

/** The editor's incomplete-work reason, under the same CommonMark rule. */
export const workIncompleteReason = (message: string): Option.Option<string> =>
  scanIncomplete(message, "Work")

/**
 * The last marker with a reason for the given marker word: the last one
 * outside quotes, or the last quoted one when there is no other.
 */
const scanIncomplete = (
  message: string,
  marker: Marker,
): Option.Option<string> => {
  const source = String.replace(carriageReturn, lineEnd)(message)
  const lines = String.split(source, lineEnd)
  const tokens = parser.parse(source, {})
  const reasonPast = lastReasonPast(lines, tokens, markerPatterns(marker))
  return Option.orElse(reasonPast(codeAndQuoteTypes), () =>
    reasonPast(codeTypes),
  )
}

/** The last reason in `lines` that no token of the given types covers. */
const lastReasonPast =
  (
    lines: ReadonlyArray<string>,
    tokens: ReadonlyArray<BlockToken>,
    patterns: ReadonlyArray<RegExp>,
  ) =>
  (hidingTypes: ReadonlyArray<string>): Option.Option<string> => {
    const ranges = hiddenRanges(tokens, hidingTypes)
    const hidden = hiddenLines(ranges, Arr.length(lines))
    const reasons = Arr.zipWith(lines, hidden, reasonOutside(patterns))
    return Arr.last(Arr.getSomes(reasons))
  }

/** The marker's words: as the briefs write them, as a title, in capitals. */
const markerWords = (marker: Marker): string =>
  `(?:${marker} [Ii]ncomplete|${String.toUpperCase(marker)} INCOMPLETE)`

/** The two forms of a marker line: plain, and in backticks as a whole. */
const markerPatterns = (marker: Marker): ReadonlyArray<RegExp> => [
  new RegExp(`^${lead}${markerWords(marker)}${plainRest}`, "u"),
  new RegExp(`^${lead}\`+${markerWords(marker)}${codeRest}`, "u"),
]

/**
 * For each of `lineCount` lines, whether a range of `ranges` covers it, in
 * one pass over the ranges ordered by their first line (F2 of review
 * mxeyxbs6-gide3w): each range is read a constant number of times after the
 * sort, so many small fenced blocks cost linear work, not one comparison per
 * line and range. Exported so a test can count the reads.
 */
export const hiddenLines = (
  ranges: ReadonlyArray<LineRange>,
  lineCount: number,
): ReadonlyArray<boolean> => {
  const ordered: ReadonlyArray<LineRange> = Arr.sort(ranges, byFirst)
  const [reach, runs] = Arr.mapAccum(ordered, 0, runsAfter(lineCount))
  return [...Arr.flatten(runs), ...run(false, lineCount - reach)]
}

/** Ranges ordered by their first line. */
const byFirst = Order.mapInput(Order.Number, ([first]: LineRange) => first)

/**
 * The flags a range adds after the lines already flagged up to `reach`: the
 * uncovered lines before it, then the lines it covers past `reach`, both
 * within `lineCount`; and the new reach.
 */
const runsAfter =
  (lineCount: number) =>
  (
    reach: number,
    [first, end]: LineRange,
  ): readonly [number, ReadonlyArray<boolean>] => {
    const start = Math.min(Math.max(first, reach), lineCount)
    const stop = Math.min(Math.max(end, reach), lineCount)
    return [stop, [...run(false, start - reach), ...run(true, stop - start)]]
  }

/** `count` copies of `flag`; none when `count` is not positive. */
const run = (flag: boolean, count: number): ReadonlyArray<boolean> =>
  globalThis.Array.from({ length: Math.max(count, 0) }, () => flag)

/** The line ranges of the tokens whose type is one of `hidingTypes`. */
const hiddenRanges = (
  tokens: ReadonlyArray<BlockToken>,
  hidingTypes: ReadonlyArray<string>,
): ReadonlyArray<LineRange> => {
  const hides = (token: BlockToken) => Arr.contains(hidingTypes, token.type)
  return Arr.flatMap(Arr.filter(tokens, hides), rangeOf)
}

/**
 * The lines a token covers, none when it has no map. Its `map` field holds
 * data, not the array method a plain `.map` read names.
 */
const rangeOf = (token: BlockToken): ReadonlyArray<LineRange> =>
  Option.toArray(Option.fromNullishOr(Struct.get(token, "map")))

/**
 * The reason `line` gives when it is a marker and no hidden range covers
 * it; none otherwise.
 */
const reasonOutside =
  (patterns: ReadonlyArray<RegExp>) => (line: string, hidden: boolean) =>
    Option.flatMap(
      Option.filter(Option.some(String.trim(line)), () => !hidden),
      markerReason(patterns),
    )

/** The reason a marker line gives; none for any other line. */
const markerReason = (patterns: ReadonlyArray<RegExp>) => (line: string) => {
  const reasonBy = (pattern: RegExp) =>
    Option.flatMap(String.match(pattern)(line), reasonGroup)
  return Option.firstSomeOf(Arr.map(patterns, reasonBy))
}

/** The text the marker's `reason` group captured, if it captured any. */
const reasonGroup = (found: RegExpMatchArray): Option.Option<string> =>
  Option.flatMap(Option.fromNullishOr(found.groups), (groups) =>
    Record.get(groups, "reason"),
  )
