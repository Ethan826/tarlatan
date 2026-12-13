// Review mxmc2wsl-utz8dk F1 and review mxmdg6wx-a3yyps F1 (owner rulings
// R3, R6 F1 and R9): a findings file with a carriage return anywhere, at a
// line's end (CRLF) or inside it (a lone CR, which Markdown reads as a line
// end), a body line's included, is refused, at the first line holding one,
// in file order with every other violation; on the same line, the carriage
// return is named. A recorded id holding a CR cannot be named: its heading
// line holds one.
// Counterexamples: a judge that reads only heading lines, so a CRLF body
// passes; one that refuses only a CR ending a line, so `Fix.\r## Owner's
// notes` passes, though a Markdown reader sees a second notes section; a CR
// line named after a later violation, or an earlier violation hidden
// behind it; no finding section named before it.
//
// New behavior: at the base the judge does not exist (stub: it gives none),
// so each row fails at its `toEqual`. The mid-line rows (review
// mxmdg6wx-a3yyps F1) also fail on the tree before that correction, which
// kept only a line ending in a CR, at the same `toEqual`.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import * as judged from "../../src/features/findings-file-judged.ts"
import { findingsFileParts } from "../../src/format/findings-file.ts"

const f1 = "## op-2:F1 (major)"
const f2 = "## op-2:F2 (minor)"
const unknown = "## op-2:F9 (major)"
const notes = "## Owner's notes"

/** The heading the draft renders for a recorded id holding a lone CR. */
const crId = "## op-2:F\r3 (major)"

/** The file of these lines, each ended by a newline. */
const file = (...lines: ReadonlyArray<string>) => `${lines.join("\n")}\n`

/** The violation at `line` for `reason`. */
const at = (line: number, reason: string) =>
  Option.some({ line, reason: `line ${String(line)}: ${reason}` })

const cr = "the line holds a carriage return; lines end with LF only"
const noFinding = `\`${unknown}\` heads no finding of the review corrected`

describe("findingsFileViolation refuses a carriage return anywhere", () => {
  it.each([
    [
      "in a body",
      file("# Findings", f1, "First.\r", "Second.\r", f2),
      at(3, cr),
    ],
    ["throughout", `# Findings\r\n${f1}\r\n`, at(1, cr)],
    [
      "after a later finding's heading",
      file("# Findings", f1, "First.", f2, "Second.\r"),
      at(5, cr),
    ],
    [
      "after an earlier violation, which is named",
      file("# Findings", f1, unknown, "Body.\r"),
      at(3, noFinding),
    ],
    [
      "in a file with no finding section",
      file("# Findings", notes, "Fix it.\r"),
      at(3, cr),
    ],
    [
      "mid-line, before a second notes heading",
      file("# Findings", notes, "Fix.", f1, `Fix.\r${notes}`),
      at(5, cr),
    ],
    [
      "mid-line, before a heading no finding renders",
      file("# Findings", f1, `x\r${unknown}`, f2),
      at(3, cr),
    ],
    [
      "mid-line, before a later violation",
      file("# Findings", f1, "a\rb", "text", unknown),
      at(3, cr),
    ],
  ])("%s", (_name, text, violation) => {
    const parts = findingsFileParts(text)
    expect(judged.findingsFileViolation(parts, [f1, f2])).toEqual(violation)
  })

  it("inside a heading the draft renders for a recorded id", () => {
    const parts = findingsFileParts(file("# Findings", f1, crId, "Body."))
    expect(judged.findingsFileViolation(parts, [f1, crId])).toEqual(at(3, cr))
  })
})
