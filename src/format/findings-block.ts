// Finding the last fenced json block of a reviewer's reply, apart from
// findings.ts because it is a small line scanner with its own state.
import { Array, Option, Record, String, pipe } from "effect"
import { NoFindingsBlock } from "../domain/findings.ts"

/** A fence's marker (its run of backticks or tildes) and info string. */
interface Fence {
  readonly marker: string
  readonly info: string
}

/** A block opened and not yet closed, with the lines read so far. */
interface OpenBlock {
  readonly marker: string
  readonly isJson: boolean
  readonly body: ReadonlyArray<string>
}

/** The scan of a message: the open block and the last closed json body. */
interface Scan {
  readonly open: Option.Option<OpenBlock>
  readonly lastJson: Option.Option<ReadonlyArray<string>>
}

/** The info string that marks the findings block. */
const jsonInfo = "json"

/** An opening backtick fence, with its marker and its info string. */
const backtickOpening = /^ {0,3}(?<marker>`{3,})(?<info>[^`]*)$/

/** An opening tilde fence, with its marker and its info string. */
const tildeOpening = /^ {0,3}(?<marker>~{3,})(?<info>.*)$/

/** A line that could close a block: a marker and trailing spaces only. */
const closingFence = /^ {0,3}(?<marker>`{3,}|~{3,})[ \t]*$/

/** The scan before the first line: no open block, no json body yet. */
const emptyScan: Scan = { open: Option.none(), lastJson: Option.none() }

/** The text of the last json block in `text`, its lines joined. */
export const lastJsonBody = (text: string): Option.Option<string> =>
  pipe(
    Array.fromIterable(String.linesIterator(text)),
    Array.reduce(emptyScan, scanLine),
    endOfMessage,
    joinedLastJson,
  )

/** The failure for a message with no json block. */
export const noBlock = () => new NoFindingsBlock()

/** Reads one line: outside a block it may open one, inside it may close. */
const scanLine = (scan: Scan, line: string): Scan =>
  Option.match(scan.open, {
    onNone: () => scanOutside(scan, line),
    onSome: (open) => scanInside(scan, open, line),
  })

/** Outside a block, an opening fence opens one; other lines are prose. */
const scanOutside = (scan: Scan, line: string): Scan =>
  pipe(
    openingFence(line),
    Option.map(openedBy(scan)),
    Option.getOrElse(() => scan),
  )

/** Inside a block, a closing fence closes it; any other line is its text. */
const scanInside = (scan: Scan, open: OpenBlock, line: string): Scan =>
  closes(open, line) ? closeBlock(scan, open) : extendBlock(scan, open, line)

/** The scan with a block opened by `fence`. */
const openedBy =
  (scan: Scan) =>
  (fence: Fence): Scan => ({
    ...scan,
    open: Option.some({
      marker: fence.marker,
      isJson: String.trim(fence.info) === jsonInfo,
      body: [],
    }),
  })

/** The scan with `open` closed; a json block becomes the last json body. */
const closeBlock = (scan: Scan, open: OpenBlock): Scan => ({
  open: Option.none(),
  lastJson: open.isJson ? Option.some(open.body) : scan.lastJson,
})

/** The scan with `line` added to the open block's text. */
const extendBlock = (scan: Scan, open: OpenBlock, line: string): Scan => ({
  ...scan,
  open: Option.some({ ...open, body: Array.append(open.body, line) }),
})

/** The end of the message closes a block still open (CommonMark 4.5). */
const endOfMessage = (scan: Scan): Scan =>
  Option.match(scan.open, {
    onNone: () => scan,
    onSome: (open) => closeBlock(scan, open),
  })

/** The last json body's lines joined by newlines. */
const joinedLastJson = (scan: Scan): Option.Option<string> =>
  Option.map(scan.lastJson, Array.join("\n"))

/** The fence `line` opens, if it opens one. */
const openingFence = (line: string): Option.Option<Fence> =>
  pipe(
    String.match(backtickOpening)(line),
    Option.orElse(() => String.match(tildeOpening)(line)),
    Option.flatMap(fenceOf),
  )

/**
 * Whether `line` closes `open`: a closing fence whose marker starts with
 * the open marker, so it is the same character and at least as long.
 */
const closes = (open: OpenBlock, line: string): boolean =>
  pipe(
    String.match(closingFence)(line),
    Option.flatMap(groupNamed("marker")),
    Option.exists(String.startsWith(open.marker)),
  )

/** The marker and info string a fence pattern captured. */
const fenceOf = (match: RegExpMatchArray): Option.Option<Fence> =>
  Option.all({
    marker: groupNamed("marker")(match),
    info: groupNamed("info")(match),
  })

/** The text a match captured in the group called `name`. */
const groupNamed = (name: string) => (match: RegExpMatchArray) =>
  pipe(Option.fromNullishOr(match.groups), Option.flatMap(Record.get(name)))
