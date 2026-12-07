// The next review's brief lists the paths the reviewed edit deleted (Codex
// editing design, Deletions; owner, D3): with `deletedPaths`, a section
// "Deleted by the previous step" after "Changed paths", each path a JSON
// string on its own line, and the sentence that the owner did not ask for
// them unless the task says so; with none or an empty list the brief is
// as before. Counterexample: a deletion seen only in `status`.
import { describe, expect, it } from "@effect/vitest"
import { reviewBrief } from "../../src/format/brief.ts"
import { base, treeA } from "../features/session-fixtures.ts"

const input = {
  task: "Add a greeting.\n",
  rulings: [],
  tree: treeA,
  baseRevision: base,
  changedPaths: [],
  lastHandoff: "Done.\n",
  coverage: "Coverage.",
}

describe("the review brief's deletions", () => {
  it("lists each deleted path after the changed paths", () => {
    const text = reviewBrief({
      ...input,
      deletedPaths: ["src/old.ts", "a\nb.txt"],
    })
    expect(text).toContain(
      "## Deleted by the previous step\n\n" +
        "The previous step deleted these paths, each as a JSON string. " +
        "Judge\nwhether the task called for each deletion.\n\n" +
        '"src/old.ts"\n"a\\nb.txt"',
    )
    expect(text.indexOf("## Changed paths")).toBeLessThan(
      text.indexOf("## Deleted by the previous step"),
    )
  })

  it("is the brief as before with no deletion", () => {
    expect(reviewBrief({ ...input, deletedPaths: [] })).toBe(
      reviewBrief(input),
    )
  })
})
