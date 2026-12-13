// Dogfood-40a ruling 1, Features' half: `findingsFileViolation` judges a
// findings file's parts against the heading lines of the findings the
// correction may answer, comparing whole lines and never parsing an id or
// a severity, and names the first violation in file order with its line;
// `answerableFindings` gives those findings: a usable review's recorded
// ones, or, after a stopped review, the ones its handoff reported at its
// digest (the fact), never the kept file's.
// Counterexamples: a judge that requires every recorded finding, rejects
// edited bodies or takes notes in one position only; a heading matched by
// its id alone; a duplicate or a second notes section accepted; a notes
// section between two sections accepted (review mxmbfwzw-mloe22 F1, new
// behavior: the base and the first implementation pass it); a later
// violation named before an earlier one; a stopped review answered from
// the recorded findings of another review.
//
// At the base the module does not exist (stub: `findingsFileViolation`
// gives none, `answerableFindings` an empty list). Labels (review
// mxmc2wsl-utz8dk F4): the passing shapes, and "still takes a heading only
// one finding renders", are regression guards, which pass with the stub;
// every other test is new behavior and fails at the base at the assertion
// its comment names. The row of notes before a second notes heading
// answers that review's F2; its F1, CRLF, is in findings-file-crlf.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import {
  NotStoppedReview,
  StoppedWithFindings,
} from "../../src/features/stopped-review-fact.ts"
import {
  answerableFindings,
  findingsFileViolation,
} from "../../src/features/findings-file-judged.ts"
import { findingsFileParts } from "../../src/format/findings-file.ts"
import { findingHeading } from "../../src/format/findings.ts"
import { sessionOf } from "./session-fold-fixtures.ts"
import { opId } from "./session-fixtures.ts"
import { finding } from "./rulings-fixtures.ts"
import { twoFindings } from "./rulings-logs.ts"

const f1 = "## op-2:F1 (major)"
const f2 = "## op-2:F2 (minor)"
const notes = "## Owner's notes"
const headings = [f1, f2]

/** The file of these lines, each ended by a newline. */
const file = (...lines: ReadonlyArray<string>) => `${lines.join("\n")}\n`

/** The draft of F1 and F2, as `renderFindingsDraft` lays it out. */
const draft = file("# Findings", "", f1, "", "First.", "", f2, "", "Second.")

/** The violation of `text`, if any. */
const judged = (text: string) =>
  findingsFileViolation(findingsFileParts(text), headings)

/** The violation at `line` for `reason`. */
const at = (line: number, reason: string) =>
  Option.some({ line, reason: `line ${String(line)}: ${reason}` })

/** The reason for a heading that matches no finding. */
const noFinding = (heading: string) =>
  `\`${heading}\` heads no finding of the review corrected`

const blank = "no `# Findings` line; the file is blank"
const before = "text before `# Findings`; only blank lines may precede it"
const loose =
  "text outside a section, between `# Findings` and the first heading"
const secondNotes = "a second `## Owner's notes` section"
const twice = `\`${f1}\` is a second section for one finding`
const middleNotes =
  "`## Owner's notes` between two sections; the notes come first or last"
const noSection =
  "no finding section; a correction answers at least one finding"

// Regression guard: the judge stub gives none for every row.
describe("findingsFileViolation passes the draft's shape", () => {
  it.each([
    ["the unedited draft", draft],
    ["the draft with F2 deleted", file("# Findings", "", f1, "", "First.")],
    ["the draft with F1 deleted", file("# Findings", f2, "", "Second.")],
    [
      "the draft with edited bodies",
      file("# Findings", f1, "Fix only `a.ts`.", "### x", f2, "# Other", ""),
    ],
    ["notes first", file("# Findings", notes, "Do not edit b.", f1, "One.")],
    ["notes last", `${draft}\n${notes}\n\nFix F1 first.\n`],
    ["blank lines before the title", `\n  \n${draft}`],
  ])("%s", (_name, text) => {
    expect(judged(text)).toEqual(Option.none())
  })
})

// New behavior: each row fails at the base at its `toEqual` (the stub's
// none).
describe("findingsFileViolation names the first violation and its line", () => {
  const unknown = "## op-2:F9 (major)"
  const severity = "## op-2:F2 (major)"
  const earlier = "## op-1:F1 (major)"
  const coordinator = "## coordinator:C1 (minor)"
  it.each([
    ["an empty file", "", at(1, blank)],
    ["a blank file", "\n \n", at(1, blank)],
    [
      "text before the title",
      file("", "Fix R1.", "# Findings", f1),
      at(2, before),
    ],
    ["a heading before the title", file(f1, "# Findings", f1), at(1, before)],
    ["loose text", file("# Findings", "", "Fix both.", f1), at(3, loose)],
    ["an unknown id", file("# Findings", unknown), at(2, noFinding(unknown))],
    [
      "a changed severity",
      file("# Findings", f1, severity),
      at(3, noFinding(severity)),
    ],
    [
      "another review's F1",
      file("# Findings", earlier, f2),
      at(2, noFinding(earlier)),
    ],
    [
      "a coordinator id",
      file("# Findings", f1, coordinator),
      at(3, noFinding(coordinator)),
    ],
    [
      "another level-2 heading",
      file("# Findings", f1, "## Also"),
      at(3, noFinding("## Also")),
    ],
    ["a finding twice", file("# Findings", f1, f2, "", f1), at(5, twice)],
    [
      "two notes sections",
      file("# Findings", notes, f1, notes),
      at(4, secondNotes),
    ],
    [
      "no finding section",
      file("", "# Findings", "", notes, "Fix it."),
      at(2, noSection),
    ],
    [
      "a membership violation before a shape one",
      file("# Findings", unknown, notes, notes),
      at(2, noFinding(unknown)),
    ],
    [
      "a shape violation before a membership one",
      file("# Findings", notes, notes, unknown),
      at(3, secondNotes),
    ],
    [
      "notes between two findings",
      file("# Findings", f1, "One.", notes, "Fix F1 first.", f2, "Two."),
      at(4, middleNotes),
    ],
    [
      "notes between a finding and another heading",
      file("# Findings", f1, notes, "", "## Also"),
      at(3, middleNotes),
    ],
    [
      "notes between a finding and its second section",
      file("# Findings", f1, notes, f1),
      at(3, middleNotes),
    ],
    [
      "notes between a finding and a second notes heading",
      file("# Findings", f1, notes, notes, f2),
      at(3, middleNotes),
    ],
  ])("%s", (_name, text, violation) => {
    expect(judged(text)).toEqual(violation)
  })
})

// Review mxmbfwzw-mloe22 F2, new behavior: a heading two findings of the
// review render alike names neither, so it is refused at its line, though
// their ids differ. Counterexample: a judge that takes any heading the list
// holds, so a submitted copy cannot say which finding it answered.
describe("findingsFileViolation refuses a heading two findings share", () => {
  const first = { ...finding("F1"), severity: "minor (major" }
  const second = { ...finding("F1 (minor"), severity: "major" }
  const rendered = [first, second].map(findingHeading(opId(2)))
  const shared = "## op-2:F1 (minor (major)"
  const sharedReason =
    `\`${shared}\` heads more than one finding of the review ` + "corrected"

  // New behavior: fails at the base at its `toEqual` (the stub's "").
  it("renders both findings with the one heading", () => {
    expect(rendered).toEqual([shared, shared])
  })

  // New behavior: fails at the base at its `toEqual` (the stub's none).
  it("names the shared heading's line", () => {
    const text = file("# Findings", "", shared, "", "Fix it.")
    expect(findingsFileViolation(findingsFileParts(text), rendered)).toEqual(
      at(3, sharedReason),
    )
  })

  // Regression guard: the stub gives none.
  it("still takes a heading only one finding renders", () => {
    const own = findingHeading(opId(2))(finding("F2"))
    const text = file("# Findings", own, "Fix it.")
    expect(
      findingsFileViolation(findingsFileParts(text), [...rendered, own]),
    ).toEqual(Option.none())
  })
})

describe("answerableFindings", () => {
  const session = sessionOf(twoFindings)
  const reported = [{ ...finding("F7"), severity: "minor" }]

  // New behavior: each test below fails at the base at its first `toEqual`
  // (the stub's empty list), the one for a review that recorded none
  // excepted, a regression guard.
  it("gives a usable review's recorded findings", () => {
    expect(answerableFindings(session, opId(2), Option.none())).toEqual([
      finding("F1"),
      finding("F2"),
    ])
    expect(
      answerableFindings(session, opId(2), Option.some(new NotStoppedReview())),
    ).toEqual([finding("F1"), finding("F2")])
  })

  it("gives none for a review that recorded none", () => {
    expect(answerableFindings(session, opId(1), Option.none())).toEqual([])
  })

  it("gives a stopped review's reported findings, never recorded ones", () => {
    const stopped = new StoppedWithFindings({
      reason: "cache denied",
      findings: reported,
    })
    expect(answerableFindings(session, opId(2), Option.some(stopped))).toEqual(
      reported,
    )
  })
})
