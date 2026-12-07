// Two brief rules of dogfood-25. The implement and correct briefs hold a
// "Searching" section of their own (owner ruling 10): search the worktree
// with `rg` through Bash rather than file by file, with none of the
// reviewer's wording and no claim of a read boundary. And the scoped
// review's "Since the last review" tells the reviewer to report every owner
// or coordinator ruling the tree does not yet satisfy (ruling 9), even one
// that rules on no finding; a whole-tree review's brief does not.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { Revision, RulingId } from "../../src/domain/ids.ts"
import {
  correctBrief,
  implementBrief,
  reviewBrief,
} from "../../src/format/brief.ts"
import { reviewInput, searchingSection, tree } from "./brief-fixtures.ts"

const implement = implementBrief({
  task: "T.\n",
  rulings: [],
  checkCommands: [],
})
const correct = correctBrief({
  task: "T.\n",
  rulings: [],
  findingsFile: "F.\n",
  priorHandoff: "",
  tree,
  checkCommands: [],
})

/** A ruling that names no finding of any review. */
const unrelated = {
  id: RulingId.make("R1"),
  text: "Keep the greeting in one file.",
  supersedes: Option.none(),
  supersededBy: Option.none(),
}

/** The words the scoped brief adds for the rulings (ruling 9). */
const rulingsLine =
  "Also report, as a\nfinding, every owner or coordinator ruling given in " +
  "this brief that the\ntree does not yet satisfy"

describe("the editing briefs' Searching section (dogfood-25)", () => {
  it.each([
    ["implement", implement],
    ["correct", correct],
  ])("the %s brief holds the section's text", (_name, brief) => {
    expect(brief).toContain(`${searchingSection}\n\n## Denials`)
    expect(brief).toContain("search the working directory with `rg`")
    expect(brief).not.toContain("nothing in this session may write")
    expect(brief).not.toContain("Search the tree with `rg` through Bash.")
  })
})

describe("the scoped brief's rulings line (dogfood-25)", () => {
  const since = {
    sinceTree: Revision.make("a".repeat(40)),
    tree,
    changedPaths: [],
    findings: "- op-2:F1 (major): The greeting lacks a name.\n",
    fromCorrection: true,
    rulings: [],
  }

  it("is in a since-last brief given a ruling on no finding", () => {
    const brief = reviewBrief({
      ...reviewInput,
      rulings: [unrelated],
      sinceLast: since,
    })
    expect(brief).toContain("R1: Keep the greeting in one file.")
    expect(brief).toContain(rulingsLine)
  })

  it("is not in a whole-tree brief", () => {
    const brief = reviewBrief({ ...reviewInput, rulings: [unrelated] })
    expect(brief).not.toContain("coordinator ruling")
  })
})
