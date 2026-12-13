// The findings file `correct --findings` takes (dogfood-40a ruling 1): the
// line `# Findings`, then one section per finding the correction answers,
// each headed by the line `renderFindingsDraft` renders for that finding,
// and at most one `## Owner's notes` section of free text, first or last.
// Format splits a file into its parts; Features judges them against the
// headings of the corrected review's findings; Program refuses a file that
// breaks the contract with `FindingsFileMalformed`, before launch.
import { Option, Schema } from "effect"

/**
 * The line a findings file opens with, after blank lines only; the draft's
 * first line.
 */
export const findingsFileTitle = "# Findings"

/**
 * The heading of the one free-text section a findings file may hold, first
 * or last among its sections: what to fix and how, and what not to touch.
 */
export const ownerNotesHeading = "## Owner's notes"

/**
 * What every heading line of a findings file begins with: a line that
 * begins with it is a heading, whatever follows.
 */
export const sectionHeadingPrefix = "## "

/** One line of a findings file and its number, counted from 1. */
export interface FindingsFileLine {
  readonly number: number
  readonly text: string
}

/**
 * A findings file split by its headings: the first line that is not blank
 * (none for an empty or blank file), the first line after it that is not
 * blank and comes before every heading, every heading line after it, in
 * file order, and the first line of the file that holds a carriage return,
 * at its end (CRLF) or inside it (refused anywhere: owner rulings R3 and
 * R9). Bodies are not kept: they are free text.
 */
export interface FindingsFileParts {
  readonly opening: Option.Option<FindingsFileLine>
  readonly loose: Option.Option<FindingsFileLine>
  readonly headings: ReadonlyArray<FindingsFileLine>
  readonly carriageReturn: Option.Option<FindingsFileLine>
}

/**
 * The first place a findings file breaks the contract: its line, counted
 * from 1, and what is wrong there.
 */
export interface FindingsFileViolation {
  readonly line: number
  readonly reason: string
}

const findingsFileMalformedClass = Schema.TaggedError<FindingsFileMalformed>()

/**
 * The owner's findings file at `path` breaks the findings file contract
 * (dogfood-40a ruling 1) first at `line`, for `reason`, which names the
 * line too. A refusal of the owner's file, as `FindingsFileUnreadable` is
 * (ruling 2): `correct` stops before batch I, nothing is published or
 * appended but the expiry of every armed waiver, and nothing launches.
 */
export class FindingsFileMalformed extends findingsFileMalformedClass(
  "FindingsFileMalformed",
  { path: Schema.String, line: Schema.Int, reason: Schema.String },
) {}
