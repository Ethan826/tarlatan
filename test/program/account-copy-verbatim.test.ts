// How `tl account` reads and prints a contract copy's own words (review
// mxnbusg2-bevhyn F5 and F6; new behavior). F5: dogfood-40a's contract
// lets the owner write free text in a finding's section, so a `File:` line
// after a paragraph of it is still the section's `File:` line, and an
// edit there is shown as edited, not as missing. F6: the owner's notes are
// kept verbatim, a line of white space at either end included, and printed
// verbatim, each backslash as it is; text holding a character kept off the
// terminal is written reversibly under a fence marked `escaped`, so the
// two never print alike. Counterexamples: only the first nonblank line
// read as the `File:` line; backslashes doubled in plain notes; boundary
// white-space lines dropped.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option } from "effect"
import { FileLineEdited } from "../../src/domain/account-justification.ts"
import { shownFinding } from "../../src/features/account-finding-shown.ts"
import * as judged from "../../src/features/findings-file-judged.ts"
import { escapedInfo, fenced } from "../../src/format/account-fenced.ts"
import { copyReading } from "../../src/format/findings-copy-sections.ts"
import { findingsFileParts } from "../../src/format/findings-file.ts"
import { op } from "../features/account-fixtures.ts"
import { contractText, finding } from "./account-copy-fixtures.ts"

/** The recorded finding, on a.txt. */
const f1 = finding("F1", "major", "a.txt")

/** The heading the draft renders for F1. */
const heading = "## op-2:F1 (major)"

/** F1's section: the owner's prose, then the `File:` line edited. */
const proseFirst = [
  heading,
  "I moved the fix; the line below is mine.",
  "File: `b.txt`",
  f1.summary,
]

/** Notes with backslashes and a white-space line at each end. */
const notes = "  \nKeep C:\\dir\\file and a lone \\ as they are.\n   "

/** Notes holding an escape character beside a backslash. */
const unsafeNotes = "colour \\ \u001b[31m"

/** No overrule, ruling or change recorded. */
const noRecords = { overrules: [], rulings: [], changes: [], settlements: [] }

describe("tl account's reading of a contract copy's own words", () => {
  it("finds a File: line after the owner's prose", () => {
    const text = contractText([proseFirst])
    const parts = findingsFileParts(text)
    expect(judged.findingsFileViolation(parts, [heading])).toEqual(
      Option.none(),
    )
    const reading = copyReading(text)
    expect(reading.sections).toEqual([
      { heading, fileLine: Option.some("b.txt") },
    ])
    const shown = shownFinding(
      noRecords,
      op(2),
      f1,
      Arr.head(reading.sections),
      Option.some(1),
    )
    expect(shown.edited).toEqual(
      Option.some(new FileLineEdited({ line: "b.txt" })),
    )
  })

  it("keeps the notes verbatim and prints them so", () => {
    const text = contractText([[heading, "File: `a.txt`", f1.summary]], notes)
    expect(copyReading(text).notes).toEqual(Option.some(notes))
    expect(fenced(notes)).toEqual([
      "",
      "```",
      "  ",
      "Keep C:\\dir\\file and a lone \\ as they are.",
      "   ",
      "```",
      "",
    ])
  })

  // Review mxncve6r-hqjbjs F4 (new behavior): only the one empty line the
  // draft puts after the notes' heading, and the one before the next
  // heading or ending the file, are not the owner's; further empty lines
  // at either end are kept, with the notes last and first. Counterexample:
  // every empty line at the ends stripped, so the two copies read alike.
  it("keeps empty lines at the notes' ends beyond the draft's own", () => {
    const section = [heading, "File: `a.txt`", f1.summary]
    const padded = "\n\nKeep this.\n"
    const last = contractText([section], padded)
    expect(copyReading(last).notes).toEqual(Option.some(padded))
    expect(copyReading(contractText([section], "Keep this.")).notes).toEqual(
      Option.some("Keep this."),
    )
    const first =
      `# Findings\n\n## Owner's notes\n\n${padded}\n\n` +
      `${section.join("\n\n")}\n`
    expect(copyReading(first).notes).toEqual(Option.some(padded))
    expect(fenced(padded)).toEqual([
      "",
      "```",
      "",
      "",
      "Keep this.",
      "",
      "```",
      "",
    ])
  })

  it("escapes only text holding an unsafe character, and marks it", () => {
    expect(fenced(unsafeNotes)).toEqual([
      "",
      `\`\`\`${escapedInfo}`,
      "colour \\\\ \\u{1b}[31m",
      "```",
      "",
    ])
  })
})
