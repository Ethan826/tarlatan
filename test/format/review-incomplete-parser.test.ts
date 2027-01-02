// The stop marker scan on CommonMark's parser (C1 of dogfood-27; second
// gate F1 of dogfood-26): a line of three backticks whose info string holds
// a backtick opens no fence, so the marker after it is read; a `>` line
// inside an open top-level fence does not close it; a marker in indented
// code is not read; the last eligible marker outside a quote is the one
// read, and a quoted one only when there is no other (0.3.19).
// Counterexamples: the hand-written fence rules, which took the first line
// for an opener and the `>` line for a quote ending the fence.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { incompleteReason } from "../../src/format/review-incomplete.ts"

/** The lines of a message, joined with newlines. */
const message = (...lines: ReadonlyArray<string>) => lines.join("\n")

describe("the stop marker on CommonMark's parser (C1)", () => {
  it("reads the marker after backticks whose info holds a backtick", () => {
    const text = message("```a`b", "Review incomplete: stopped")
    expect(incompleteReason(text)).toEqual(Option.some("stopped"))
  })

  it("keeps a top-level fence open across a > line", () => {
    const text = message(
      "```",
      "> quoted inside the fence",
      "Review incomplete: example only",
      "```",
    )
    expect(incompleteReason(text)).toEqual(Option.none())
  })

  it("does not read a marker in indented code", () => {
    const text = message("Before.", "", "    Review incomplete: example")
    expect(incompleteReason(text)).toEqual(Option.none())
  })

  it("reads the last eligible marker outside a quote", () => {
    const text = message(
      "Review incomplete: first",
      "",
      "> Review incomplete: quoted",
      "",
      "Review incomplete: last",
      "",
      "> Review incomplete: quoted again",
    )
    expect(incompleteReason(text)).toEqual(Option.some("last"))
    const quotedOnly = message("> Review incomplete: one", "", "Done.")
    expect(incompleteReason(quotedOnly)).toEqual(Option.some("one"))
  })

  it("reads a marker after carriage-return line ends", () => {
    const fenced = "```\r\nReview incomplete: inside\r\n```"
    const text = `${fenced}\r\nReview incomplete: out`
    expect(incompleteReason(text)).toEqual(Option.some("out"))
  })
})
