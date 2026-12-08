// A reviewer's own word that it stopped before its review was done
// (roadmap, "An incomplete review recorded as passing"; dogfood-26 ruling
// 11, owner confirmed; owner ruling R1): a line `Review incomplete:
// <reason>` in its final message, on its own line, outside any fenced block
// and not quoted. The brief asks for it directly before the final JSON
// block; it is read wherever it stands outside a fence or a quote, so a
// misplaced marker still keeps a stopped review from reading as a pass. A
// marker inside a fenced block or a `>` quote, such as one quoting the
// brief, is not one.
//
// Fences are found as Markdown's containers place them (correction F9): a
// line's `>` quote marks and then its list item markers are set aside
// before a fence is looked for, so a fence opened on a list item's first
// line or inside a quote is seen, and its closing line is not taken for an
// opener. A fence also ends where its container does: at a line with fewer
// quote marks than its opener had, or, for a fence opened in a list item,
// at a line with text indented less than the item's content.
//
// A fence line is indented at most three columns past its container
// (correction F2 of review mxe4ebka-qkut4m): the scan keeps its list item's
// content indent, 0 outside one, and a line indented four or more past it
// is indented code (or a paragraph's continuation), never a fence. A tab
// advances to the next multiple of four columns, as in CommonMark.
import { Array as Arr, Option, Record, String } from "effect"

/**
 * An open fence: its run of ` or ~, the quote marks before its opener and
 * the indent of its list item's content (0 outside a list item).
 */
interface OpenFence {
  readonly run: string
  readonly quotes: number
  readonly indent: number
}

/**
 * Where a scan of the message stands: in a fence or not, the content
 * indent of the list item it is in (0 outside one), and a reason.
 */
interface Scan {
  readonly fence: Option.Option<OpenFence>
  readonly item: number
  readonly reason: Option.Option<string>
}

/** One line: how many `>` quote marks begin it, and the text after them. */
interface Line {
  readonly quotes: number
  readonly rest: string
}

/** The marker line, its reason not blank. */
const markerPattern = /^Review incomplete: (?<reason>.*\S.*)$/u

/** A line that opens or closes a fenced block: three or more ` or ~. */
const fencePattern = /^(?<fence>`{3,}|~{3,})/u

/** The `>` quote marks that begin a line, each indented at most 3. */
const quotePattern = /^(?<prefix>(?: {0,3}> ?)*)/u

/** The list item markers that begin a line's text: `-`, `*`, `+`, `1.`. */
const listPattern = /^(?<prefix>(?: {0,3}(?:[-*+]|\d{1,9}[.)])(?: +|$))+)/u

/** The quote mark. */
const quoteMark = ">"

/** The tab character, and the columns between its stops. */
const tab = "\t"
const tabStop = 4

/** The most columns a fence line is indented past its container. */
const maxFenceIndent = 3

/** Before the first line: no fence, no list item, no marker. */
const start: Scan = { fence: Option.none(), item: 0, reason: Option.none() }

/**
 * The reason of the last marker in `message` outside a fence and a quote;
 * none when it holds no such line.
 */
export const incompleteReason = (message: string): Option.Option<string> =>
  Arr.reduce(String.split(message, "\n"), start, scanned).reason

/** The scan after one more line. */
const scanned = (scan: Scan, raw: string): Scan => {
  const line = lineOf(raw)
  return Option.match(scan.fence, {
    onSome: (open) => insideFence(scan, open, line),
    onNone: () => outsideFence(scan, line),
  })
}

/**
 * A line inside the fence `open`: past the fence's container it is read
 * as outside; a closing line, indented at most three past the container,
 * closes the fence; any other line is skipped.
 */
const insideFence = (scan: Scan, open: OpenFence, line: Line): Scan =>
  containerEnded(open, line)
    ? outsideFence(closed(scan), line)
    : closingLine(open, line)
      ? closed(scan)
      : scan

/** Whether `line` closes `open`, indented at most three past its item. */
const closingLine = (open: OpenFence, line: Line): boolean =>
  indentWidth(line.rest) - open.indent <= maxFenceIndent &&
  closesFence(open.run, String.trim(line.rest))

/** The scan with its fence closed. */
const closed = (scan: Scan): Scan => ({ ...scan, fence: Option.none() })

/**
 * Whether `line` lies past the container the fence `open` was opened in:
 * fewer quote marks, or, in a list item, text indented less than the
 * item's content.
 */
const containerEnded = (open: OpenFence, line: Line): boolean =>
  line.quotes < open.quotes ||
  (open.indent > 0 &&
    String.isNonEmpty(String.trim(line.rest)) &&
    indentWidth(line.rest) < open.indent)

/**
 * A line outside a fence: it opens one when indented at most three past
 * its list item, is a marker, or is neither. Either way the scan takes
 * the line's list item.
 */
const outsideFence = (scan: Scan, line: Line): Scan => {
  const listLead = prefixOf(listPattern, line.rest)
  const item = itemAfter(scan.item, line.rest, listLead)
  const body = String.trim(String.slice(String.length(listLead))(line.rest))
  const indent = fenceIndent(item, line.rest, listLead)
  return Option.match(openedWithin(indent, body), {
    onSome: (run) => ({
      ...scan,
      item,
      fence: Option.some(openFence(run, line, item)),
    }),
    onNone: () => ({
      ...scan,
      item,
      reason: Option.orElse(markerReason(line), () => scan.reason),
    }),
  })
}

/**
 * The content indent of the list item a line leaves the scan in: the
 * line's own item when it begins one; else the current item, kept by a
 * blank line or one indented at least as far, and ended (0) by text
 * indented less.
 */
const itemAfter = (current: number, rest: string, listLead: string): number =>
  String.isNonEmpty(listLead)
    ? String.length(listLead)
    : keepsItem(current, rest)
      ? current
      : 0

/** Whether a line is blank or indented at least to the item's content. */
const keepsItem = (current: number, rest: string): boolean =>
  String.isEmpty(String.trim(rest)) || indentWidth(rest) >= current

/** The fence `body` opens when it is indented `indent`, at most three. */
const openedWithin = (indent: number, body: string): Option.Option<string> =>
  indent <= maxFenceIndent ? fenceOpened(body) : Option.none()

/**
 * How far past its list item's content a line's text is indented: 0 on
 * an item's first line, whose markers are set aside, else its indent less
 * the item's.
 */
const fenceIndent = (item: number, rest: string, listLead: string): number =>
  String.isNonEmpty(listLead) ? 0 : indentWidth(rest) - item

/** The fence `run` opens on `line`, in the list item indented `item`. */
const openFence = (run: string, line: Line, item: number): OpenFence => ({
  run,
  quotes: line.quotes,
  indent: item,
})

/** A raw line split into its quote marks and the text after them. */
const lineOf = (raw: string): Line => {
  const prefix = prefixOf(quotePattern, raw)
  return {
    quotes: Arr.length(Arr.filter(Arr.fromIterable(prefix), isQuoteMark)),
    rest: String.slice(String.length(prefix))(raw),
  }
}

/** The run of ` or ~ a line opens a fence with, if it opens one. */
const fenceOpened = (trimmed: string): Option.Option<string> =>
  Option.flatMap(String.match(fencePattern)(trimmed), groupNamed("fence"))

/**
 * Whether a line closes the fence `open`: the same character, at least as
 * many times, and nothing else.
 */
const closesFence = (open: string, trimmed: string): boolean =>
  Option.exists(fenceOpened(trimmed), closingRun(open, trimmed))

/** Whether a run of fence characters is the whole line and closes `open`. */
const closingRun =
  (open: string, trimmed: string) =>
  (run: string): boolean =>
    run === trimmed && String.startsWith(open)(run)

/** The reason a marker line gives; none for any other line or a quote. */
const markerReason = (line: Line): Option.Option<string> =>
  line.quotes > 0
    ? Option.none()
    : Option.flatMap(
        String.match(markerPattern)(String.trim(line.rest)),
        groupNamed("reason"),
      )

/** What `pattern`'s group `prefix` matches at the start of `text`. */
const prefixOf = (pattern: RegExp, text: string): string =>
  Option.getOrElse(
    Option.flatMap(String.match(pattern)(text), groupNamed("prefix")),
    () => "",
  )

/**
 * The column the text of `text` starts at: each space one column, each
 * tab to the next multiple of four.
 */
const indentWidth = (text: string): number =>
  Arr.reduce(Arr.takeWhile(Arr.fromIterable(text), isIndent), 0, advanced)

/** Whether a character indents a line: a space or a tab. */
const isIndent = (character: string): boolean =>
  character === " " || character === tab

/** The column after one more whitespace character at `column`. */
const advanced = (column: number, character: string): number =>
  character === tab ? column + tabStop - (column % tabStop) : column + 1

/** Whether a character is the quote mark. */
const isQuoteMark = (character: string): boolean => character === quoteMark

/** The text a match's group `name` captured, if it captured any. */
const groupNamed =
  (name: string) =>
  (found: RegExpMatchArray): Option.Option<string> =>
    Option.flatMap(Option.fromNullishOr(found.groups), (groups) =>
      Record.get(groups, name),
    )
