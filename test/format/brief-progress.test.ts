// The progress checklist (roadmap, "A step's progress at a glance";
// dogfood-26 ruling 10): the implement and correct briefs each hold a
// "Progress" section, right before "Task", that asks for a numbered
// checklist as the first message, from the task's Steps and Tests table or
// from the findings, in the `- [ ] <n>. <item>` form, posted again ticked
// (`- [x]`) at each milestone. A heading alone fails here; so does wording
// without either checkbox form or without the items' source. The review
// brief has none.
import { describe, expect, it } from "@effect/vitest"
import {
  correctBrief,
  implementBrief,
  reviewBrief,
  snapshotCoverage,
} from "../../src/format/brief.ts"
import { tree } from "./brief-fixtures.ts"
import {
  correctProgressSection,
  implementProgressSection,
} from "./brief-progress-fixtures.ts"

const implement = implementBrief({
  task: "Add a greeting.\n",
  rulings: [],
  checkCommands: [],
})

const correct = correctBrief({
  task: "Add a greeting.\n",
  rulings: [],
  findingsFile: "F1: wrong name.\n",
  priorHandoff: "Done.\n",
  tree,
  checkCommands: [],
})

describe("the progress checklist in the editing briefs (dogfood-26)", () => {
  it("asks the implementer for a checklist from Steps and Tests", () => {
    expect(implement).toContain(`${implementProgressSection}\n\n## Task\n`)
    expect(implementProgressSection).toContain("first message")
    expect(implementProgressSection).toContain("Steps and of its Tests table")
    expect(implementProgressSection).toContain("`- [ ] <n>. <item>`")
    expect(implementProgressSection).toContain("`- [x] <n>. <item>`")
    expect(implementProgressSection).toContain("At each milestone")
  })

  it("asks the corrector for a checklist from the findings", () => {
    expect(correct).toContain(`${correctProgressSection}\n\n## Task\n`)
    expect(correctProgressSection).toContain("one line per finding")
    expect(correctProgressSection).toContain("`- [ ] <n>. <finding>`")
    expect(correctProgressSection).toContain("`- [x] <n>. <finding>`")
  })

  it("leaves the review brief without one", () => {
    const review = reviewBrief({
      task: "T.\n",
      rulings: [],
      tree,
      baseRevision: tree,
      changedPaths: [],
      lastHandoff: "",
      coverage: snapshotCoverage,
    })
    expect(review).not.toContain("## Progress")
  })
})
