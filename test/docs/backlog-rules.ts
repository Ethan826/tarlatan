// The rules of the Queue in `docs/backlog.md` (dogfood-57 rulings 4 and 5;
// R7 of review my9mbopf-a94yuh), as a function over text that gives the
// problems it finds, none when the text keeps the rules. The gate is
// strict: it reads the raw lines and parses no Markdown. Exactly one line
// is "## Queue", and its section ends at the next line that starts with
// `#`. In it, after blank lines, come the exact header line, the exact
// separator line, and the rows, one after another; the rows end at the
// first blank line. A row is `| Q<number> | item | class | origin | <day> |
// <day or spine> |`, with one space on each side of each cell, no empty
// cell, and no `|` or backslash in a cell; its cells decode with Schema.
// No other line of the section has a `|`, no id occurs twice, and the Queue
// holds at most 20 rows, or none. Each "Expires" is "spine" or a day after
// the last train closed. A line with `<!--` is a problem too, and so is a
// backlog whose statement of the trains has one (backlog-preamble.ts),
// since then no day is known. No row is skipped. Nothing reads the clock.
import { Array as Arr, Option, Result, Schema } from "effect"
import {
  commentProblems,
  Day,
  lineName,
  trainStateOf,
} from "./backlog-preamble.ts"

/** The most rows the Queue may hold (backlog: "at most 20 items"). */
export const queueCap = 20

/** The Queue's heading line. */
const queueHeading = "## Queue"

/** The Queue's columns, in order. */
const queueColumns = ["Id", "Item", "Class", "Origin", "Entered", "Expires"]

/** The Queue's exact header line. */
const headerLine = `| ${queueColumns.join(" | ")} |`

/** The Queue's exact separator line. */
const separatorLine = `|${queueColumns.map(() => "---").join("|")}|`

/** What "Expires" of a spine item reads. */
const spine = "spine"

/** The problem of a preamble without the day the last train closed. */
const noClosedDay = "the preamble gives no day on which the last train closed"

/** A cell's text: no space at either end, and no backslash. */
const Cell = Schema.String.check(
  Schema.isPattern(/^[^\s\\](?:[^\\]*[^\s\\])?$/u),
)

/** One row of the Queue, decoded. */
const QueueRow = Schema.Struct({
  Id: Schema.String.check(Schema.isPattern(/^Q[1-9]\d{0,3}$/u)),
  Item: Cell,
  Class: Cell,
  Origin: Cell,
  Entered: Day,
  Expires: Schema.Union([Schema.Literal(spine), Day]),
})

/** A line of the backlog: its index, and its text. */
interface Line {
  readonly index: number
  readonly text: string
}

/** The problems of the Queue in `backlog` (see the module comment). */
export const queueProblems = (backlog: string): ReadonlyArray<string> => {
  const lines = backlog.split("\n").map((text, index) => ({ index, text }))
  const closedDay = Result.match(trainStateOf(backlog), {
    onFailure: () => Option.none<string>(),
    onSuccess: (state) => Option.some(state.closed.day),
  })
  return [
    ...commentProblems("the backlog", backlog),
    ...(Option.isNone(closedDay) ? [noClosedDay] : []),
    ...sectionProblems(lines, closedDay),
  ]
}

/** Whether a line has no text but white space. */
const isBlank = (line: Line): boolean => line.text.trim() === ""

/** The problems of the Queue's section. */
const sectionProblems = (
  lines: ReadonlyArray<Line>,
  closedDay: Option.Option<string>,
): ReadonlyArray<string> => {
  const headings = lines.filter((line) => line.text === queueHeading)
  const [heading] = headings
  if (headings.length !== 1 || heading === undefined)
    return [`the backlog has ${String(headings.length)} Queue headings`]
  const after = lines.slice(heading.index + 1)
  const end = after.findIndex((line) => line.text.startsWith("#"))
  const section = end < 0 ? after : after.slice(0, end)
  const header = section.findIndex((line) => !isBlank(line))
  if (header < 0) return ["the Queue has no table"]
  return tableProblems(section.slice(header), closedDay)
}

/** The problems of the section's lines from the table's header on. */
const tableProblems = (
  lines: ReadonlyArray<Line>,
  closedDay: Option.Option<string>,
): ReadonlyArray<string> => {
  const [header, separator] = lines
  if (header?.text !== headerLine)
    return [`${named(header)}: not the Queue's header`]
  if (separator?.text !== separatorLine)
    return [`${named(separator)}: not the Queue's separator`]
  const body = lines.slice(2)
  const end = body.findIndex(isBlank)
  const rows = end < 0 ? body : body.slice(0, end)
  const rest = end < 0 ? [] : body.slice(end)
  return [
    ...capProblems(rows.length),
    ...rows.flatMap((row) => rowProblems(row, closedDay)),
    ...rows.flatMap(repeatedId(rows)),
    ...rest.filter((line) => line.text.includes("|")).map(strayProblem),
  ]
}

/** The name of a line, or of the section's end when there is none. */
const named = (line: Line | undefined): string =>
  line === undefined ? "the Queue's end" : lineName(line.index)

/** The problem of more rows than the cap. */
const capProblems = (count: number): ReadonlyArray<string> =>
  count > queueCap
    ? [`the Queue has ${String(count)} rows, over ${String(queueCap)}`]
    : []

/** The problems of one row: its borders, its cells, its expiry. */
const rowProblems = (
  row: Line,
  closedDay: Option.Option<string>,
): ReadonlyArray<string> => {
  const where = named(row)
  const parts = row.text.split("|")
  if (parts.length < 2 || parts[0] !== "" || parts.at(-1) !== "")
    return [`${where}: not a row of the Queue`]
  const cells = parts.slice(1, -1).map(unpadded)
  return [
    ...cellCountProblems(where, cells.length),
    ...Result.match(decodedRow(cells), {
      onFailure: (issue) => [`${where}: does not decode: ${String(issue)}`],
      onSuccess: (decoded) => expiryProblems(where, decoded.Expires, closedDay),
    }),
  ]
}

/**
 * A cell's text without the one space on each side; the cell as written
 * when it has none, so that it fails to decode.
 */
const unpadded = (cell: string): string =>
  cell.length > 2 && cell.startsWith(" ") && cell.endsWith(" ")
    ? cell.slice(1, -1)
    : cell

/** A row's cells, named by the columns and decoded. */
const decodedRow = (cells: ReadonlyArray<string>) =>
  Schema.decodeUnknownResult(QueueRow)(
    Object.fromEntries(Arr.zip(queueColumns, cells)),
  )

/** The problem of a row written with more or fewer cells than the header. */
const cellCountProblems = (at: string, written: number) =>
  written === queueColumns.length
    ? []
    : [`${at}: ${String(written)} cells, not ${String(queueColumns.length)}`]

/** An expiry on the day the last train closed or earlier. */
const expiryProblems = (
  at: string,
  expires: string,
  closedDay: Option.Option<string>,
): ReadonlyArray<string> =>
  expires !== spine && Option.exists(closedDay, (day) => expires <= day)
    ? [`${at}: expires on ${expires}, not after the last train closed`]
    : []

/** A row's id: its first cell, as written. */
const idOf = (row: Line): string => row.text.split("|")[1] ?? ""

/** The problem of a row whose id an earlier row of `rows` has. */
const repeatedId =
  (rows: ReadonlyArray<Line>) =>
  (row: Line, index: number): ReadonlyArray<string> =>
    rows.slice(0, index).some((earlier) => idOf(earlier) === idOf(row))
      ? [`${named(row)}: the id ${idOf(row).trim()} occurs twice`]
      : []

/** The problem of a line with a `|` outside the table. */
const strayProblem = (line: Line): string =>
  `${named(line)}: a row outside the Queue's table`
