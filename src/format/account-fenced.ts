// Text printed whole in `tl account`'s Markdown (dogfood-40b2 ruling 3):
// the owner's notes and a free-form findings copy, each as a fenced code
// block whose fence of backticks is longer than any run of them in the
// text, so no line of it can close the block or read as Markdown. Text
// that holds no character kept off the terminal (domain/printable.ts) is
// printed verbatim, backslashes and white space as they are (review
// mxnbusg2-bevhyn F6); text that holds one is written reversibly, each
// backslash doubled, and its fence says so with the info string
// `escaped`, so the two never print alike. Apart from
// account-justification.ts so each stays short.
import { Array as Arr, Option, String } from "effect"
import { isUnsafe, reversiblyPrintable } from "../domain/printable.ts"

/** A run of backticks. */
const backtickRuns = /`+/g

/** The character a fence is made of. */
const backtick = "`"

/** The shortest fence of a fenced code block. */
const shortestFence = 3

/** The longest run when no backticks occur. */
const noBackticks = 0

/** What ends a line. */
const lineEnd = "\n"

/** The info string of a fence around text written reversibly. */
export const escapedInfo = "escaped"

/**
 * `text` as a fenced code block between blank lines, its fence of
 * backticks longer than any run of them in it: verbatim when no line holds
 * an unsafe character, else each line written reversibly and the opening
 * fence marked {@link escapedInfo}.
 */
export const fenced = (text: string): ReadonlyArray<string> => {
  const fence = String.ReducerConcat.combineAll(
    Arr.replicate(backtick, fenceLength(text)),
  )
  const lines = String.split(text, lineEnd)
  return Arr.some(lines, holdsUnsafe)
    ? [
        String.empty,
        `${fence}${escapedInfo}`,
        ...escapedLines(lines),
        fence,
        String.empty,
      ]
    : [String.empty, fence, ...lines, fence, String.empty]
}

/** Each line written reversibly. */
const escapedLines = (lines: ReadonlyArray<string>): ReadonlyArray<string> =>
  Arr.map(lines, reversiblyPrintable)

/** Whether `line` holds a character kept off the terminal. */
const holdsUnsafe = (line: string): boolean =>
  Arr.some(Arr.fromIterable(line), isUnsafe)

/** A fence longer than the longest run of backticks in `text`. */
const fenceLength = (text: string): number =>
  Math.max(shortestFence, 1 + Arr.reduce(runsOf(text), noBackticks, longerRun))

/** Every run of backticks in `text`. */
const runsOf = (text: string): ReadonlyArray<string> =>
  Option.match(String.match(backtickRuns)(text), {
    onNone: () => Arr.empty(),
    onSome: (runs) => Arr.fromIterable(runs),
  })

/** The longer of `longest` and `run`'s length. */
const longerRun = (longest: number, run: string): number =>
  Math.max(longest, String.length(run))
