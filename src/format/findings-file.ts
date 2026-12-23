// The owner's findings file split by its headings (dogfood-40a ruling 1),
// for Features to judge: the first line that is not blank, any text after
// it before the first heading, and every heading line, each with its
// number. A heading is any line that begins `## `; the draft escapes a body
// line that would read as one (`escapedBody`, which `renderFindingsDraft`
// applies), so a summary never opens a section. Lines end at `\n`; the
// first line that holds a carriage return anywhere is kept too, for
// Features to refuse (owner rulings R3 and R9: a CR, at a line's end or
// inside it, is refused anywhere, since Markdown reads a lone CR as a line
// end and the file's lines would then not be the ones judged).
import { Array as Arr, Option, String } from "effect"
import {
  type FindingsFileLine,
  type FindingsFileParts,
  sectionHeadingPrefix,
} from "../domain/findings-file.ts"

/** What ends a line of the file. */
const lineEnd = "\n"

/**
 * A body line that would read as a heading: up to three spaces, then `#`
 * (CommonMark 0.31.2, section 4.2, ATX headings), the spaces captured.
 */
const headingLike = /^( {0,3})#/

/** The escape of {@link headingLike}: the spaces, then `\#`. */
const escapedHeading = "$1\\#"

/** Every carriage return of a body, with the `\n` after it, if any. */
const carriageReturns = /\r\n?/g

/** A carriage return, which no line of a findings file may hold. */
const carriageReturn = "\r"

/**
 * The parts of findings file `text` (see `FindingsFileParts`): its lines
 * numbered from 1, the first that is not blank as the opening, the first
 * line after it that is not blank and precedes every heading, every
 * heading after the opening, and the first line that holds a carriage
 * return, at its end or inside it. An empty file is one blank line, so it
 * has no opening.
 */
export const findingsFileParts = (text: string): FindingsFileParts => {
  const lines = Arr.map(String.split(text, lineEnd), numbered)
  const openingIndex = Arr.findFirstIndex(lines, isNotBlank)
  const after = Option.match(openingIndex, {
    onNone: () => Arr.empty(),
    onSome: (index) => Arr.drop(lines, index + 1),
  })
  return {
    opening: Option.flatMap(openingIndex, (index) => Arr.get(lines, index)),
    loose: Arr.findFirst(Arr.takeWhile(after, isBody), isNotBlank),
    headings: Arr.filter(after, isHeading),
    carriageReturn: Arr.findFirst(lines, holdsCarriageReturn),
  }
}

/**
 * `paragraph` of a draft's finding body with each line that begins with
 * `#` after up to three spaces given a backslash before that `#`, so no
 * line of it is a heading of the findings file, or of any level in
 * Markdown (dogfood-40a ruling 1). A line indented four spaces or more is
 * left as it is. A carriage return, alone or before `\n`, ends a line as
 * `\n` does, so a summary a reviewer wrote with CRLF still renders a draft
 * the contract takes (owner ruling R3).
 */
export const escapedBody = (paragraph: string): string =>
  Arr.join(Arr.map(lfLines(paragraph), escapedLine), lineEnd)

/**
 * The lines of `text`, each carriage return, and any `\n` after it,
 * ending one as `\n` does.
 */
const lfLines = (text: string): ReadonlyArray<string> =>
  String.split(String.replace(carriageReturns, lineEnd)(text), lineEnd)

/** Line `text` at position `index`, numbered from 1. */
const numbered = (text: string, index: number): FindingsFileLine => ({
  number: index + 1,
  text,
})

/** Whether `line` holds more than white space. */
const isNotBlank = (line: FindingsFileLine): boolean =>
  String.isNonEmpty(String.trim(line.text))

/** Whether `line` is a heading: it begins `## `, whatever follows. */
const isHeading = (line: FindingsFileLine): boolean =>
  String.startsWith(sectionHeadingPrefix)(line.text)

/**
 * Whether `line` holds a carriage return anywhere: a CRLF line ending, or
 * a lone CR, which Markdown reads as a line end.
 */
const holdsCarriageReturn = (line: FindingsFileLine): boolean =>
  String.includes(carriageReturn)(line.text)

/** Whether `line` is not a heading. */
const isBody = (line: FindingsFileLine): boolean => !isHeading(line)

/** `line` with a `#` after up to three leading spaces escaped. */
const escapedLine = (line: string): string =>
  String.replace(headingLike, escapedHeading)(line)
