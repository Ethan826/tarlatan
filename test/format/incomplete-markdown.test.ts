// The incomplete markers inside Markdown (0.3.19): `Work incomplete:` and
// `Review incomplete:` count at the start of a line, whatever Markdown
// stands before them or around them: bold, italics, a list item, a
// checkbox, a heading, a quotation, a table cell, an emoji, backticks around
// the marker and its reason together, or several of these. Two
// inputs are lines of real handoffs that 0.3.18 recorded as finished work.
// A line that only mentions a marker, its words in backticks or quotation
// marks, or inside a sentence,
// is no marker; five such inputs follow lines of real handoffs. A marker
// in a code block is none, in a quotation too. Counterexamples: a pattern
// that wants the bare words at the start; one that finds them anywhere in
// a line, and so records finished work as unfinished.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import {
  incompleteReason,
  workIncompleteReason,
} from "../../src/format/review-incomplete.ts"

/** The two real lines, as the agents wrote them, and their reasons. */
const real: ReadonlyArray<readonly [string, string]> = [
  [
    "**Work incomplete:** ruling R7 requires restoring Codex's earlier work " +
      "before anything else, and this session cannot run git.",
    "ruling R7 requires restoring Codex's earlier work before anything " +
      "else, and this session cannot run git.",
  ],
  [
    "**Work incomplete:** the spec commands are refused here, so I couldn't " +
      "re-measure the 3:2 test lines",
    "the spec commands are refused here, so I couldn't re-measure the 3:2 " +
      "test lines",
  ],
]

/** Each form around `MARK`, which stands for `Work` or `Review`. */
const marked: ReadonlyArray<string> = [
  "MARK incomplete: stopped",
  "MARK incomplete:stopped",
  "MARK Incomplete: stopped",
  "CAPS INCOMPLETE: stopped",
  "**MARK incomplete:** stopped",
  "**MARK incomplete**: stopped",
  "__MARK incomplete:__ stopped",
  "*MARK incomplete:* stopped",
  "***MARK incomplete:*** stopped",
  "~~MARK incomplete:~~ stopped",
  "**MARK incomplete** : stopped",
  "\u26a0\ufe0f **MARK incomplete:** stopped",
  "**\u26a0\ufe0f MARK incomplete:** stopped",
  "\u2022 MARK incomplete: stopped",
  "`MARK incomplete: stopped`",
  "- **`MARK incomplete: stopped`**.",
  "- MARK incomplete: stopped",
  "* MARK incomplete: stopped",
  "+ MARK incomplete: stopped",
  "1. MARK incomplete: stopped",
  "12) MARK incomplete: stopped",
  "- [ ] MARK incomplete: stopped",
  "- [x] **MARK incomplete:** stopped",
  "- outer\n  - **MARK incomplete:** stopped",
  "# MARK incomplete: stopped",
  "### **MARK incomplete:** stopped",
  "> MARK incomplete: stopped",
  "> > - **MARK incomplete:** stopped",
  "> Quoted paragraph\nMARK incomplete: stopped",
  "| MARK incomplete: stopped",
]

/** Messages that mention a marker and hold none. */
const unmarked: ReadonlyArray<string> = [
  "- **Row 5:** a `Review incomplete:` line does not stop an editor, and a " +
    "`Work incomplete:` line does not stop a reviewer.",
  "- **F1.** A changed handoff cannot establish whether its original bytes " +
    "contained `Review incomplete:`.",
  "- **Reviews unaffected:** the reviewer's stop notice still reads the " +
    "review marker only, so `Review incomplete:` in an editor's message has " +
    "no effect.",
  "The header was the module's `Work incomplete: <reason>` rule.",
  "- `a.test.ts` (new): an implement handoff with Work incomplete: proofs " +
    "failed is refused.",
  "`MARK incomplete:` is the line the brief asks for.",
  "- `MARK incomplete: <reason>` is the line the brief asks for.",
  '"MARK incomplete:" is the line the brief asks for.',
  "The handoff says\nmark incomplete: that is the rule.",
  "- [x] 1. Say that a check does not make the MARK incomplete",
  "**MARK incomplete:**",
  "> MARK incomplete:   ",
  "```\n**MARK incomplete:** example\n```",
  "> ```\n> MARK incomplete: example\n> ```",
  "- ```text\n  - MARK incomplete: example\n  ```",
  "    - MARK incomplete: example",
  ">     MARK incomplete: example",
]

/** `text` with `word` for each `MARK`, in other letters for the others. */
const withWord = (text: string, word: string) =>
  text
    .replaceAll("MARK", word)
    .replaceAll("mark", word.toLowerCase())
    .replaceAll("CAPS", word.toUpperCase())

describe("the incomplete markers inside Markdown (0.3.19)", () => {
  for (const [line, reason] of real)
    it(`reads the real line ${JSON.stringify(line.slice(0, 50))}`, () => {
      const handoff = `I stopped at the first step.\n\n${line}\n\nMore.\n`
      expect(workIncompleteReason(handoff)).toEqual(Option.some(reason))
      expect(incompleteReason(handoff)).toEqual(Option.none())
    })
  for (const form of marked)
    it(`reads ${JSON.stringify(form)}`, () => {
      const stopped = Option.some("stopped")
      for (const end of ["\n", "\r\n"]) {
        const text = form.replaceAll("\n", end)
        expect(workIncompleteReason(withWord(text, "Work"))).toEqual(stopped)
        expect(incompleteReason(withWord(text, "Review"))).toEqual(stopped)
      }
    })
  for (const form of unmarked)
    it(`finds no marker in ${JSON.stringify(form)}`, () => {
      expect(workIncompleteReason(withWord(form, "Work"))).toEqual(
        Option.none(),
      )
      expect(incompleteReason(withWord(form, "Review"))).toEqual(Option.none())
    })
  it("keeps the emphasis that belongs to the reason", () => {
    const reasonOf = (text: string) => workIncompleteReason(text)
    expect(reasonOf("Work incomplete: _x_ failed")).toEqual(
      Option.some("_x_ failed"),
    )
    expect(reasonOf("**Work incomplete:** **x** failed")).toEqual(
      Option.some("**x** failed"),
    )
    expect(reasonOf("**Work incomplete: stopped**")).toEqual(
      Option.some("stopped**"),
    )
    expect(reasonOf("| Work incomplete: stopped |")).toEqual(
      Option.some("stopped |"),
    )
  })
  it("prefers a marker outside quotes to a later quoted one", () => {
    const text = "**Work incomplete:** stopped\n\n> Work incomplete: <reason>\n"
    expect(workIncompleteReason(text)).toEqual(Option.some("stopped"))
  })
})
