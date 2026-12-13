// Dogfood-40a ruling 1, Format's half: `findingsFileParts` splits the
// owner's findings file into its opening line, any loose text before the
// first heading, and every heading line (any line that begins `## `), each
// numbered from 1; `findingHeading` is the heading line the draft renders;
// and `renderFindingsDraft` escapes a body line that begins with `#` after
// up to three spaces, so a summary holding `## X (major)` opens no section
// and the draft passes unedited.
// Counterexamples: a summary that opens a section; a heading the draft and
// the contract spell differently; a line number off by one.
//
// At the base, `findingsFileParts` and `findingHeading` do not exist (stub:
// `findingsFileParts` gives `{ opening: none, loose: none, headings: [],
// carriageReturn: none }`, `findingHeading` gives ""), the judge stub gives
// none (see test/features/findings-file-judged.test.ts), and a summary
// renders unescaped and with its carriage returns. Each test is labeled:
// new behavior, with the assertion that fails at the base, or regression
// guard, which passes with those stubs (review mxmc2wsl-utz8dk F4).
// The CRLF rows answer that review's F1 (owner ruling R3).
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { OpId } from "../../src/domain/ids.ts"
import * as judged from "../../src/features/findings-file-judged.ts"
import { findingsFileParts } from "../../src/format/findings-file.ts"
import {
  findingHeading,
  renderFindingsDraft,
} from "../../src/format/findings.ts"

const reviewOp = OpId.make("op-review-2")

/** A finding whose summary holds lines that would read as headings. */
const headingLikeSummary = {
  id: "F1",
  severity: "major",
  file: Option.some("a.md"),
  summary: "Two lines.\n## X (major)\n   # Findings\n    ## indented code",
}

describe("findingsFileParts", () => {
  // New behavior: fails at the base at its `toEqual` (the stub's parts).
  it("numbers the opening, the loose text and each heading from 1", () => {
    const text =
      "\n# Findings\nloose\n\n## op:F1 (major)\nbody\n" +
      "##no space\n## Owner's notes\n"
    expect(findingsFileParts(text)).toEqual({
      opening: Option.some({ number: 2, text: "# Findings" }),
      loose: Option.some({ number: 3, text: "loose" }),
      headings: [
        { number: 5, text: "## op:F1 (major)" },
        { number: 8, text: "## Owner's notes" },
      ],
      carriageReturn: Option.none(),
    })
  })

  // Regression guard: the stub's empty parts are these.
  it("gives no opening for an empty or blank file", () => {
    const none = {
      opening: Option.none(),
      loose: Option.none(),
      headings: [],
      carriageReturn: Option.none(),
    }
    expect(findingsFileParts("")).toEqual(none)
    expect(findingsFileParts("\n  \n\t\n")).toEqual(none)
  })

  // New behavior: fails at the base at its `toEqual` (the stub's parts).
  it("keeps a heading as the opening when it comes first", () => {
    expect(findingsFileParts("## op:F1 (major)\n# Findings\n")).toEqual({
      opening: Option.some({ number: 1, text: "## op:F1 (major)" }),
      loose: Option.some({ number: 2, text: "# Findings" }),
      headings: [],
      carriageReturn: Option.none(),
    })
  })

  // New behavior (review mxmc2wsl-utz8dk F1): fails at the base at its
  // first `toEqual` (the stub gives no line).
  it("keeps the first line that ends in a carriage return", () => {
    const text = "# Findings\n## op:F1 (major)\nbody\r\nmore\r\n"
    expect(findingsFileParts(text).carriageReturn).toEqual(
      Option.some({ number: 3, text: "body\r" }),
    )
    expect(findingsFileParts("# Findings\r\n").carriageReturn).toEqual(
      Option.some({ number: 1, text: "# Findings\r" }),
    )
  })

  // New behavior (review mxmdg6wx-a3yyps F1, owner ruling R9): fails at the
  // base, and on the tree before that correction, at its first `toEqual`
  // (no line kept, since the CR does not end the line).
  it("keeps the first line that holds a carriage return inside it", () => {
    const text = "# Findings\n## op:F1 (major)\nFix.\r## Owner's notes\nx\r\n"
    expect(findingsFileParts(text).carriageReturn).toEqual(
      Option.some({ number: 3, text: "Fix.\r## Owner's notes" }),
    )
    expect(findingsFileParts(text).headings).toEqual([
      { number: 2, text: "## op:F1 (major)" },
    ])
  })
})

describe("the draft against the findings file contract", () => {
  // New behavior: fails at the base at its first `toBe` (the stub's "").
  it("renders each finding's heading as findingHeading gives it", () => {
    const draft = renderFindingsDraft(reviewOp, [headingLikeSummary])
    expect(findingHeading(reviewOp)(headingLikeSummary)).toBe(
      "## op-review-2:F1 (major)",
    )
    expect(draft.split("\n")).toContain("## op-review-2:F1 (major)")
  })

  // New behavior: fails at the base at its first `toBe` (no escape).
  it("escapes a summary line that would open a section", () => {
    const draft = renderFindingsDraft(reviewOp, [headingLikeSummary])
    expect(draft).toBe(
      "# Findings\n\n## op-review-2:F1 (major)\n\nFile: `a.md`\n\n" +
        "Two lines.\n\\## X (major)\n   \\# Findings\n" +
        "    ## indented code\n",
    )
    expect(findingsFileParts(draft).headings).toEqual([
      { number: 3, text: "## op-review-2:F1 (major)" },
    ])
  })

  // Regression guard: the judge stub gives none; the escape is new behavior
  // in the test above, and the real judge refuses an unescaped summary.
  it("passes unedited when a summary holds `## X (major)`", () => {
    const draft = renderFindingsDraft(reviewOp, [headingLikeSummary])
    const headings = [findingHeading(reviewOp)(headingLikeSummary)]
    const parts = findingsFileParts(draft)
    expect(judged.findingsFileViolation(parts, headings)).toEqual(Option.none())
  })

  // New behavior (review mxmc2wsl-utz8dk F1): fails at the base at its
  // `not.toContain("\r")`, since the summary renders with its carriage
  // returns; the draft then passes the real judge unedited.
  it("renders a summary written with CRLF with LF line endings", () => {
    const crlf = {
      ...headingLikeSummary,
      summary: "First.\r\n## X (major)\r\nLast.\rEnd.",
    }
    const draft = renderFindingsDraft(reviewOp, [crlf])
    expect(draft).not.toContain("\r")
    expect(draft).toContain("First.\n\\## X (major)\nLast.\nEnd.\n")
    const headings = [findingHeading(reviewOp)(crlf)]
    const parts = findingsFileParts(draft)
    expect(judged.findingsFileViolation(parts, headings)).toEqual(Option.none())
  })

  // New behavior: fails at the base at its `toContain` (no escape).
  it("escapes a file line that would open a section", () => {
    const finding = {
      ...headingLikeSummary,
      file: Option.some("a\n## b"),
      summary: "S.",
    }
    expect(renderFindingsDraft(reviewOp, [finding])).toContain(
      "File: `a\n\\## b`",
    )
  })
})
