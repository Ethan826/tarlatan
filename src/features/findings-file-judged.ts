// The findings file contract judged (dogfood-40a ruling 1): which findings
// a correction may answer, and the first place a findings file's parts
// (Format's `findingsFileParts`) break the contract. A heading line is
// compared whole with the headings the draft renders for those findings,
// so an id or a severity is never parsed out of one: another review's F1,
// a changed severity or `coordinator:C1` matches nothing, and a heading
// two findings render alike names neither. Each finding may have one
// section, the owner's notes one, first or last, never between two
// sections, and at least one finding section is required: a correction
// answers something.
import { Array as Arr, HashSet, Option } from "effect"
import {
  type FindingsFileLine,
  type FindingsFileParts,
  type FindingsFileViolation,
  findingsFileTitle,
  ownerNotesHeading,
} from "../domain/findings-file.ts"
import type { Findings } from "../domain/findings.ts"
import type { OpId } from "../domain/ids.ts"
import type { OpenSession } from "../domain/session-state.ts"
import { recordedFindings } from "./rulings.ts"
import {
  type StoppedReviewFact,
  stoppedWithFindings,
} from "./stopped-review-fact.ts"

/**
 * The notes section as a pass has seen it: its heading's line, and whether
 * a finding section came before it, so that a later heading would leave it
 * between sections.
 */
interface NotesSeen {
  readonly line: number
  readonly afterFinding: boolean
}

/**
 * A pass over a file's headings: the finding headings seen, the notes
 * section when seen, and the first violation found.
 */
interface HeadingScan {
  readonly seen: HashSet.HashSet<string>
  readonly notes: Option.Option<NotesSeen>
  readonly violation: Option.Option<FindingsFileViolation>
}

/** The line a blank file's violation names: its first. */
const firstLine = 1

/** The pass before the first heading. */
const emptyScan: HeadingScan = {
  seen: HashSet.empty(),
  notes: Option.none(),
  violation: Option.none(),
}

/** Why a blank file breaks the contract. */
const blankFile = `no \`${findingsFileTitle}\` line; the file is blank`

/** Why text before the title breaks it. */
const textBefore =
  `text before \`${findingsFileTitle}\`; ` + "only blank lines may precede it"

/** Why text between the title and the first heading breaks it. */
const looseText =
  `text outside a section, between \`${findingsFileTitle}\` and the ` +
  "first heading"

/** Why a second notes section breaks it. */
const secondNotes = `a second \`${ownerNotesHeading}\` section`

/** Why a notes section between two sections breaks it. */
const middleNotes =
  `\`${ownerNotesHeading}\` between two sections; ` +
  "the notes come first or last"

/** Why a line holding a CR, anywhere, breaks it (owner rulings R3, R9). */
const crHeld = "the line holds a carriage return; lines end with LF only"

/** Why a file with no finding section breaks it. */
const noFindingSection =
  "no finding section; a correction answers at least one finding"

/**
 * The findings a correction of review `reviewOpId` may answer: after a
 * review its reviewer stopped with findings (dogfood-34), those its
 * handoff reported at its recorded digest, as the fact `stopped` holds
 * them, never the kept file's; otherwise those the review recorded in its
 * `FindingsRecorded`, none when it recorded none.
 */
export const answerableFindings = (
  session: OpenSession,
  reviewOpId: OpId,
  stopped: Option.Option<StoppedReviewFact>,
): Findings =>
  Option.match(Option.filter(stopped, stoppedWithFindings), {
    onNone: () =>
      Option.getOrElse(recordedFindings(session, reviewOpId), () => []),
    onSome: (fact) => fact.findings,
  })

/**
 * The first violation of the findings file contract in `parts`, in file
 * order, judged against `headings`, the lines the draft renders for the
 * findings the correction may answer; none when the file keeps it. No
 * line but blank ones is refused at line 1. Otherwise the first in file
 * order of: a line holding a carriage return anywhere (R3, R9: so no id
 * holding one can be named);
 * text before `# Findings`; text after it before the first heading; a
 * notes section after a finding section and before any other heading, a
 * second notes heading included, named at the notes' heading; a second
 * notes section; a heading that is neither `## Owner's notes` nor exactly
 * one of `headings`; a finding's second section. With none of these, and
 * no finding section, the `# Findings` line is named.
 */
export const findingsFileViolation = (
  parts: FindingsFileParts,
  headings: ReadonlyArray<string>,
): Option.Option<FindingsFileViolation> =>
  Option.match(parts.opening, {
    onNone: () => Option.some(violationAt(firstLine, blankFile)),
    onSome: (opening) => afterOpening(parts, opening, headings),
  })

/** The violation at line `line` for `reason`, which names the line. */
const violationAt = (line: number, reason: string): FindingsFileViolation => ({
  line,
  reason: `line ${String(line)}: ${reason}`,
})

/**
 * The violation after the opening line: the earlier of the first CR line
 * and the pass's violation; with neither, no finding section, if so.
 */
const afterOpening = (
  parts: FindingsFileParts,
  opening: FindingsFileLine,
  headings: ReadonlyArray<string>,
): Option.Option<FindingsFileViolation> => {
  const scan = openingScan(parts, opening, headings)
  const cr = Option.map(parts.carriageReturn, (line) =>
    violationAt(line.number, crHeld),
  )
  return Option.orElse(earlier(scan.violation, cr), () =>
    HashSet.size(scan.seen) > 0
      ? Option.none()
      : Option.some(violationAt(opening.number, noFindingSection)),
  )
}

/**
 * The pass over the file from `opening`: done at the opening when it is
 * not `# Findings`, at loose text, else over every heading.
 */
const openingScan = (
  parts: FindingsFileParts,
  opening: FindingsFileLine,
  headings: ReadonlyArray<string>,
): HeadingScan =>
  opening.text === findingsFileTitle
    ? Option.match(parts.loose, {
        onNone: () =>
          Arr.reduce(parts.headings, emptyScan, scanHeading(headings)),
        onSome: (line) => doneAt(line.number, looseText),
      })
    : doneAt(opening.number, textBefore)

/** A pass done at once, at `line` for `reason`. */
const doneAt = (line: number, reason: string): HeadingScan =>
  withViolation(emptyScan, violationAt(line, reason))

/** The earlier of `found` and `cr` in file order; `cr` on a tie. */
const earlier = (
  found: Option.Option<FindingsFileViolation>,
  cr: Option.Option<FindingsFileViolation>,
): Option.Option<FindingsFileViolation> =>
  Option.isSome(found) && Option.isSome(cr)
    ? Option.some(found.value.line < cr.value.line ? found.value : cr.value)
    : Option.orElse(found, () => cr)

/** Adds `line` to the pass; once a violation is found, the pass is done. */
const scanHeading =
  (headings: ReadonlyArray<string>) =>
  (scan: HeadingScan, line: FindingsFileLine): HeadingScan =>
    Option.isSome(scan.violation) ? scan : seeHeading(scan, line, headings)

/** The pass after heading `line`: seen, or the violation it is. */
const seeHeading = (
  scan: HeadingScan,
  line: FindingsFileLine,
  headings: ReadonlyArray<string>,
): HeadingScan => {
  const between = Option.filter(scan.notes, (notes) => notes.afterFinding)
  if (Option.isSome(between)) {
    return withViolation(scan, violationAt(between.value.line, middleNotes))
  }
  if (line.text === ownerNotesHeading) {
    return Option.isSome(scan.notes)
      ? withViolation(scan, violationAt(line.number, secondNotes))
      : { ...scan, notes: Option.some(notesAt(scan, line)) }
  }
  return seeFindingHeading(scan, line, headings)
}

/** The notes section headed at `line`, after the sections `scan` saw. */
const notesAt = (scan: HeadingScan, line: FindingsFileLine): NotesSeen => ({
  line: line.number,
  afterFinding: HashSet.size(scan.seen) > 0,
})

/**
 * The pass after heading `line`, not the notes': seen when it is the
 * heading of exactly one finding not seen before, else the violation.
 */
const seeFindingHeading = (
  scan: HeadingScan,
  line: FindingsFileLine,
  headings: ReadonlyArray<string>,
): HeadingScan => {
  const matches = Arr.filter(headings, (heading) => heading === line.text)
  if (Arr.isReadonlyArrayEmpty(matches)) {
    return withViolation(scan, violationAt(line.number, noFinding(line.text)))
  }
  if (Arr.length(matches) > 1) {
    return withViolation(scan, violationAt(line.number, ambiguous(line.text)))
  }
  return HashSet.has(scan.seen, line.text)
    ? withViolation(scan, violationAt(line.number, twice(line.text)))
    : { ...scan, seen: HashSet.add(scan.seen, line.text) }
}

/** `scan` with `violation` as its first. */
const withViolation = (
  scan: HeadingScan,
  violation: FindingsFileViolation,
): HeadingScan => ({ ...scan, violation: Option.some(violation) })

/** Why heading `heading` matches no finding. */
const noFinding = (heading: string) =>
  `\`${heading}\` heads no finding of the review corrected`

/** Why a heading two findings render alike breaks the contract. */
const ambiguous = (heading: string) =>
  `\`${heading}\` heads more than one finding of the review corrected`

/** Why a finding's second section breaks the contract. */
const twice = (heading: string) =>
  `\`${heading}\` is a second section for one finding`
