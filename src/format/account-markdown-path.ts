// A path as `tl account`'s Markdown writes it (dogfood-40b1 ruling 4;
// review mxml0ey0-tof2hb F4): written reversibly for the terminal first
// (domain/printable.ts), each space at either end then written `\u{20}`
// in the same escape, and the whole put in a CommonMark code span, inside
// which nothing is Markdown: no heading's closing `#`, no entity such as
// `&amp;`, no emphasis and no escape is read, so the span's text is the
// written path exactly, and a rename's two spans keep a literal ` to `
// inside a path apart from the words between them. The span's backtick
// run is longer than any in the path, so the path cannot close it early;
// a path that begins or ends with a backtick gets one space inside each
// end, which CommonMark strips. The text never begins or ends with a
// space of its own, so no parser's stripping can take one from it.
import { Array as Arr, Boolean, String } from "effect"
import { escapeMark, reversiblyPrintable } from "../domain/printable.ts"

/** The character a code span's delimiters are made of. */
const backtick = "`"

/** The space a padded span holds inside each end. */
const space = " "

/** Each space that only spaces separate from the text's start or end. */
const edgeSpaces = /(?<=^ *) | (?= *$)/gu

/** A space written in the reversible escape (domain/printable.ts). */
const escapedSpace = `${escapeMark}u{20}`

/** The longest run of backticks in `text` and the run it ends in. */
interface Runs {
  readonly current: number
  readonly longest: number
}

/** `path` as a Markdown code span (see the module comment). */
export const markdownPath = (path: string): string => {
  const text = String.replace(
    edgeSpaces,
    escapedSpace,
  )(reversiblyPrintable(path))
  const fence = String.repeat(longestRun(text) + 1)(backtick)
  const pad = Boolean.match(edgedByBacktick(text), {
    onTrue: () => space,
    onFalse: () => String.empty,
  })
  return `${fence}${pad}${text}${pad}${fence}`
}

/** The longest run of backticks in `text`. */
const longestRun = (text: string): number =>
  Arr.reduce(Arr.fromIterable(text), noRun, runAfter).longest

/** Before any character: no run. */
const noRun: Runs = { current: 0, longest: 0 }

/** The runs after one more character. */
const runAfter = (runs: Runs, character: string): Runs =>
  character === backtick
    ? {
        current: runs.current + 1,
        longest: Math.max(runs.longest, runs.current + 1),
      }
    : { current: 0, longest: runs.longest }

/** Whether `text` begins or ends with a backtick. */
const edgedByBacktick = (text: string): boolean =>
  String.startsWith(backtick)(text) || String.endsWith(backtick)(text)
