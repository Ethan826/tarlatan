// The stop marker beside fences that Markdown's containers hold
// (correction F9): a fence opened on a list item's first line or inside a
// quote hides an example marker inside it, and its closing line is not
// taken for an opener, so a real marker after it is read. A fence ends with
// its container. Counterexample: a closing fence read as an opener that
// hides the real marker after it.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { incompleteReason } from "../../src/format/review-incomplete.ts"

/** The lines of a message, joined with newlines. */
const message = (...lines: ReadonlyArray<string>) => lines.join("\n")

describe("the stop marker beside nested fences (correction F9)", () => {
  it("does not read a marker inside a fence opened on a list item", () => {
    const text = message(
      "- An example:",
      "- ```text",
      "  Review incomplete: example only",
      "  ```",
      "",
      "```json",
      '{"findings": []}',
      "```",
    )
    expect(incompleteReason(text)).toEqual(Option.none())
  })

  it("reads a real marker after a list item's fence", () => {
    const text = message(
      "1. ```text",
      "   Review incomplete: example only",
      "   ```",
      "",
      "Review incomplete: a denied read of the diff",
      "```json",
      '{"findings": []}',
      "```",
    )
    expect(incompleteReason(text)).toEqual(
      Option.some("a denied read of the diff"),
    )
  })

  it("reads a real marker after a fence inside a quote", () => {
    const text = message(
      "> ```",
      "> Review incomplete: quoted example",
      "> ```",
      "Review incomplete: stopped",
    )
    expect(incompleteReason(text)).toEqual(Option.some("stopped"))
  })

  it("ends a quoted fence with its quote", () => {
    const text = message(
      "> ```",
      "> Review incomplete: quoted example",
      "",
      "Review incomplete: stopped after the quote",
    )
    expect(incompleteReason(text)).toEqual(
      Option.some("stopped after the quote"),
    )
  })

  it("ends a list item's fence at text indented less than the item", () => {
    const text = message(
      "- ```",
      "  Review incomplete: inside the item",
      "Review incomplete: past the item",
    )
    expect(incompleteReason(text)).toEqual(Option.some("past the item"))
  })

  it("still hides a marker in a top-level fence", () => {
    const text = message("```", "Review incomplete: example", "```")
    expect(incompleteReason(text)).toEqual(Option.none())
  })
})
