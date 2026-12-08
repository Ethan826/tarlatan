// The stop marker beside indented code (correction F2 of review
// mxe4ebka-qkut4m): per CommonMark, a line indented four or more columns
// past its container is an indented code line, not a fence, so a backtick
// run indented that far neither opens a fence that hides the marker after
// it nor closes a fence early. Within a list item the indent counts from
// the item's content, so a fence there still hides its example marker.
// Counterexample: an indented backtick line read as a fence opener that
// hides the real marker, so a stopped review reads as passing.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { incompleteReason } from "../../src/format/review-incomplete.ts"

/** The lines of a message, joined with newlines. */
const message = (...lines: ReadonlyArray<string>) => lines.join("\n")

describe("the stop marker beside indented code (correction F2)", () => {
  it("reads the marker after a line of four spaces and backticks", () => {
    const text = message(
      "    ```",
      "",
      "Review incomplete: stopped",
      "```json",
      "[]",
      "```",
    )
    expect(incompleteReason(text)).toEqual(Option.some("stopped"))
  })

  it("reads the marker after a tab-indented backtick line", () => {
    const text = message("\t```", "", "Review incomplete: stopped")
    expect(incompleteReason(text)).toEqual(Option.some("stopped"))
  })

  it("does not close a top-level fence at an indented backtick line", () => {
    const text = message(
      "```text",
      "    ```",
      "Review incomplete: example only",
      "```",
    )
    expect(incompleteReason(text)).toEqual(Option.none())
  })

  it("counts a list item's fence indent from the item's content", () => {
    const text = message(
      "1.  An example:",
      "",
      "    ```text",
      "    Review incomplete: example only",
      "    ```",
      "",
      "Review incomplete: a denied read",
    )
    expect(incompleteReason(text)).toEqual(Option.some("a denied read"))
  })

  it("hides the example inside that list item's fence", () => {
    const text = message(
      "1.  An example:",
      "",
      "    ```text",
      "    Review incomplete: example only",
      "    ```",
    )
    expect(incompleteReason(text)).toEqual(Option.none())
  })
})
