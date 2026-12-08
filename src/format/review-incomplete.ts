// A reviewer's own word that it stopped before its review was done
// (roadmap, "An incomplete review recorded as passing"; dogfood-26 ruling
// 11, owner confirmed; owner ruling R1): a line `Review incomplete:
// <reason>` in its final message, on its own line, outside any code block
// and not quoted. The brief asks for it directly before the final JSON
// block; it is read wherever it stands outside code or a quote, so a
// misplaced marker still keeps a stopped review from reading as a pass. A
// marker inside a fenced or indented code block or a `>` quote, such as
// one quoting the brief, is not one.
//
// Which lines are code and which are quoted is CommonMark's rule, so a
// published parser decides it (C1 of dogfood-27; docs/dependency-intake.md):
// markdown-it 14.3.3 in its `commonmark` preset parses the message, and
// every line its `fence`, `code_block` and `blockquote_open` tokens cover is
// set aside, containers (list items, quotes) and their ends included. What
// counts as the marker stays tarlatan's rule: the trimmed line matches
// {@link markerPattern}. The line ends are normalized as markdown-it
// normalizes them, so its line numbers name the same lines.
import MarkdownIt from "markdown-it"
import { Array as Arr, Option, Order, Record, String, Struct } from "effect"

/** A range of lines a token covers: from its first to before its end. */
export type LineRange = readonly [number, number]

/** One block token as the scan reads it: its type and the lines it covers. */
interface BlockToken {
  readonly type: string
  readonly map: LineRange | null
}

/** The marker line, its reason not blank. */
const markerPattern = /^Review incomplete: (?<reason>.*\S.*)$/u

/**
 * The block tokens whose lines hold no marker: fenced code, indented code
 * and a quote (from its opening token, which covers the quote's lines).
 */
const hidingTypes: ReadonlyArray<string> = [
  "fence",
  "code_block",
  "blockquote_open",
]

/** A carriage return, alone or before a newline: a line end to markdown-it. */
const carriageReturn = /\r\n?/gu

/** The line end every line end is normalized to. */
const lineEnd = "\n"

/** The parser, in CommonMark's preset. */
const parser = new MarkdownIt("commonmark")

/**
 * The reason of the last marker in `message` outside code and quotes; none
 * when it holds no such line.
 */
export const incompleteReason = (message: string): Option.Option<string> => {
  const source = String.replace(carriageReturn, lineEnd)(message)
  const lines = String.split(source, lineEnd)
  const hidden = hiddenLines(
    hiddenRanges(parser.parse(source, {})),
    Arr.length(lines),
  )
  const reasons = Arr.zipWith(lines, hidden, reasonOutside)
  return Arr.last(Arr.getSomes(reasons))
}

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

/** The line ranges of the tokens that hide a marker. */
const hiddenRanges = (
  tokens: ReadonlyArray<BlockToken>,
): ReadonlyArray<LineRange> => Arr.flatMap(Arr.filter(tokens, hides), rangeOf)

/** Whether a token's lines hold no marker. */
const hides = (token: BlockToken): boolean =>
  Arr.contains(hidingTypes, token.type)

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
const reasonOutside = (line: string, hidden: boolean): Option.Option<string> =>
  hidden ? Option.none() : markerReason(line)

/** The reason a marker line gives; none for any other line. */
const markerReason = (line: string): Option.Option<string> =>
  Option.flatMap(String.match(markerPattern)(String.trim(line)), reasonGroup)

/** The text the marker's `reason` group captured, if it captured any. */
const reasonGroup = (found: RegExpMatchArray): Option.Option<string> =>
  Option.flatMap(Option.fromNullishOr(found.groups), (groups) =>
    Record.get(groups, "reason"),
  )
