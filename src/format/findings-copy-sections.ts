// A findings copy that keeps the findings file contract (dogfood-40a ruling
// 1), read for `tl account` (dogfood-40b2 rulings 2 and 3): each finding
// section's heading and its `File:` line, and the owner's notes verbatim.
// Only a copy Features has judged to keep the contract is read this way;
// any other copy is printed whole. A section runs from its heading line,
// one that begins `## `, to the next heading or the end of the file.
import { Array as Arr, Option, String } from "effect"
import type {
  CopyReading,
  CopySectionRead,
} from "../domain/account-justification.ts"
import {
  ownerNotesHeading,
  sectionHeadingPrefix,
} from "../domain/findings-file.ts"

/** One section: its heading line and the lines after it, before the next. */
interface Section {
  readonly heading: string
  readonly body: ReadonlyArray<string>
}

/** What ends a line of the file. */
const lineEnd = "\n"

/** What the draft's `File:` line begins with. */
const filePrefix = "File: "

/** The draft's `File:` line, the file as inline code. */
const quotedFile = /^File: `(?<file>.*)`$/

/**
 * The copy `text` read (see the module comment): its finding sections in
 * file order, and the body of its `## Owner's notes` section without the
 * empty lines before and after it, none when it has no such section.
 */
export const copyReading = (text: string): CopyReading => {
  const sections = sectionsOf(String.split(text, lineEnd))
  return {
    sections: Arr.map(Arr.filter(sections, isFindingSection), sectionRead),
    notes: Option.map(Arr.findFirst(sections, isNotes), notesText),
  }
}

/**
 * The value of a `File:` line `line`: the file between backticks as the
 * draft writes it, or else the text after `File: `; none for another line.
 */
export const fileLineValue = (line: string): Option.Option<string> =>
  String.startsWith(filePrefix)(line)
    ? Option.some(fileValue(line))
    : Option.none()

/**
 * The value of a line that begins `File: `: the file between backticks as
 * the draft writes it, or else the text after `File: `.
 */
const fileValue = (line: string): string =>
  Option.getOrElse(
    Option.flatMap(String.match(quotedFile)(line), quotedValue),
    () => String.slice(String.length(filePrefix))(line),
  )

/** The sections of `lines`, each from a heading to the next. */
const sectionsOf = (lines: ReadonlyArray<string>): ReadonlyArray<Section> => {
  const starts = Arr.getSomes(Arr.map(lines, headingIndex))
  const ends = Arr.append(Arr.drop(starts, 1), Arr.length(lines))
  return Arr.zipWith(starts, ends, sectionBetween(lines))
}

/** The index of `line` when it is a heading. */
const headingIndex = (line: string, index: number): Option.Option<number> =>
  String.startsWith(sectionHeadingPrefix)(line)
    ? Option.some(index)
    : Option.none()

/** The section headed at `start`, its body up to `end`. */
const sectionBetween =
  (lines: ReadonlyArray<string>) =>
  (start: number, end: number): Section => ({
    heading: Option.getOrElse(Arr.get(lines, start), () => String.empty),
    body: Arr.take(Arr.drop(lines, start + 1), end - start - 1),
  })

/** Whether `section` is the owner's notes. */
const isNotes = (section: Section): boolean =>
  section.heading === ownerNotesHeading

/** Whether `section` is a finding's, not the owner's notes. */
const isFindingSection = (section: Section): boolean => !isNotes(section)

/**
 * A finding section's heading and the value of its `File:` line: the first
 * line of its body that begins `File: `, wherever it is, since the
 * contract lets the owner write free text before it (review
 * mxnbusg2-bevhyn F5).
 */
const sectionRead = (section: Section): CopySectionRead => ({
  heading: section.heading,
  fileLine: Arr.findFirst(section.body, fileLineValue),
})

/**
 * The notes' body verbatim, without the one empty line that separates it
 * from its heading and the one that ends it before the next heading or the
 * end of the file, as the draft writes them; any further empty line, and a
 * line of white space, is the owner's and is kept (review mxnbusg2-bevhyn
 * F6; review mxncve6r-hqjbjs F4).
 */
const notesText = (section: Section): string =>
  Arr.join(
    Arr.reverse(withoutOneEmpty(Arr.reverse(withoutOneEmpty(section.body)))),
    lineEnd,
  )

/** `lines` without its first line when that line holds nothing at all. */
const withoutOneEmpty = (
  lines: ReadonlyArray<string>,
): ReadonlyArray<string> =>
  Option.exists(Arr.head(lines), String.isEmpty) ? Arr.drop(lines, 1) : lines

/** The file a match of {@link quotedFile} captured. */
const quotedValue = (match: RegExpMatchArray): Option.Option<string> =>
  Option.flatMap(Option.fromNullishOr(match.groups), (groups) =>
    Option.fromNullishOr(groups.file),
  )
