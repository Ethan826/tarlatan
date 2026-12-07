// The scoped review's brief (client selection design, "The scoped brief";
// dogfood-23 owner ruling 11): "Since the last review" after the changed
// paths, written out here so a change of wording fails; its findings
// introduced as the correction's file or as the review's record; the empty
// diff's sentence; the whole-tree paths kept; and the Claude reviewer's
// search rule. A brief without either input is today's, byte for byte. A
// scoped brief asks the reviewer to report every ruling it gives that the
// tree does not yet satisfy, including one that rules on no finding; a
// whole brief does not (dogfood-25 owner ruling 9).
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { Revision, RulingId } from "../../src/domain/ids.ts"
import { reviewBrief } from "../../src/format/brief.ts"
import { sinceLastSection } from "../../src/format/brief-since.ts"
import { base, reviewInput, single, tree } from "./brief-fixtures.ts"

const sinceTree = Revision.make("a".repeat(40))

const ruling = {
  id: RulingId.make("R1"),
  text: "Finding F1 of review op-2 is overruled: optional.",
  supersedes: Option.none(),
  supersededBy: Option.none(),
}

/** A coordinator's ruling that rules on no finding. */
const unrelatedRuling = {
  id: RulingId.make("R2"),
  text: "R3 (coordinator): the CHANGELOG lists every new test file.",
  supersedes: Option.none(),
  supersededBy: Option.none(),
}

/** The instruction to report rulings the tree does not yet satisfy. */
const rulingsInstruction =
  "Also report, as a\n" +
  "finding, every owner or coordinator ruling given in this brief that the\n" +
  "tree does not yet satisfy, whether or not it rules on one of those\n" +
  "findings."

const since = {
  sinceTree,
  tree,
  changedPaths: [single("M", "greeting.txt")],
  findings: "- op-2:F1 (major, greeting.txt): The greeting lacks a name.\n",
  fromCorrection: true,
  rulings: [ruling],
}

/** The section for `since`, written out. */
const expectedSection =
  "## Since the last review\n\n" +
  `The last review was given tree ${sinceTree}. You review tree\n` +
  `${tree}.\n\n` +
  "From `git diff-tree -r --name-status` between the two trees, each\n" +
  "path as a JSON string:\n\n" +
  '- M "greeting.txt"\n\n' +
  "The findings the last correction was given:\n\n" +
  "- op-2:F1 (major, greeting.txt): The greeting lacks a name.\n\n" +
  "The owner's rulings on them:\n\n" +
  "R1: Finding F1 of review op-2 is overruled: optional.\n\n" +
  "Check that each finding above is fixed or ruled on. Also report, as a\n" +
  "finding, every owner or coordinator ruling given in this brief that the\n" +
  "tree does not yet satisfy, whether or not it rules on one of those\n" +
  "findings. Review the changed paths and what they touch; read other files\n" +
  "only to follow a change. Report new findings in the same block as any\n" +
  "other."

/** A whole-tree review's opening paragraph, which names the base. */
const plainScope =
  `You review tree ${tree}, a snapshot of the working directory, against\n` +
  `base revision ${base}. The working directory holds that tree. Do not\n` +
  "change anything in it."

/** A since-last review's opening (review finding F1): one baseline. */
const sinceScope =
  `You review tree ${tree}, a snapshot of the working directory, for the\n` +
  `changes since the last review, which was given tree ${sinceTree}.\n` +
  `The working directory holds tree ${tree}, not the last review's.\n` +
  "Do not change anything in it.\n" +
  '"Since the last review" below lists those changes and the findings in\n' +
  `play. The changed paths against base revision ${base} are context:\n` +
  "they show what the session as a whole has changed."

/** The base-to-tree path list, kept in a since-last brief. */
const baseToTreePaths =
  "## Changed paths\n\n" +
  "From `git diff-tree -r --name-status` between the base revision and " +
  "the\ntree, each path as a JSON string:\n\n" +
  '- M "src/a b.ts"\n'

describe("the scoped brief's section", () => {
  it("is the exact text for a fixture", () => {
    expect(sinceLastSection(since)).toBe(expectedSection)
  })

  it("introduces a review's recorded findings as the review's", () => {
    const text = sinceLastSection({ ...since, fromCorrection: false })
    expect(text).toContain("The findings the last review recorded:\n\n")
    expect(text).not.toContain("the last correction")
  })

  it("says no path changed for an empty diff, and None. for no ruling", () => {
    const text = sinceLastSection({ ...since, changedPaths: [], rulings: [] })
    expect(text).toContain("\n\nNo path changed since the last review.\n\n")
    expect(text).toContain("The owner's rulings on them:\n\nNone.\n\n")
    expect(text).toContain("The findings the last correction was given:")
  })

  it("follows the whole-tree changed paths in the review brief", () => {
    const brief = reviewBrief({ ...reviewInput, sinceLast: since })
    const paths = brief.indexOf("## Changed paths")
    const section = brief.indexOf("## Since the last review")
    const handoff = brief.indexOf("## Handoff from the previous step")
    expect([paths < section, section < handoff]).toEqual([true, true])
    expect(brief).toContain(`${expectedSection}\n\n## Handoff`)
  })

  it("names the since-last scope in the opening, base paths as context", () => {
    const brief = reviewBrief({ ...reviewInput, sinceLast: since })
    const expected = reviewBrief(reviewInput)
      .replace(plainScope, sinceScope)
      .replace("## Handoff", `${expectedSection}\n\n## Handoff`)
    expect(reviewBrief(reviewInput)).toContain(plainScope)
    expect(brief).toBe(expected)
    expect(brief).toContain(baseToTreePaths)
  })

  it("leaves the brief as it was without a scope or a search rule", () => {
    const plain = reviewBrief(reviewInput)
    expect(plain).not.toContain("Since the last review")
    expect(plain).not.toContain("## Searching")
  })

  // Ruling 9 (finding F8 of review mxdgizrc-u04zr5): the instruction covers
  // every ruling the brief gives, so the input holds a coordinator ruling
  // that rules on no finding; a whole brief with the same ruling lacks it.
  it("asks for unmet rulings, an unrelated one given; whole briefs not", () => {
    const rulings = [unrelatedRuling]
    const scoped = reviewBrief({
      ...reviewInput,
      rulings,
      sinceLast: { ...since, rulings: [ruling, unrelatedRuling] },
    })
    expect(scoped).toContain(unrelatedRuling.text)
    expect(scoped).toContain(rulingsInstruction)
    const whole = reviewBrief({ ...reviewInput, rulings })
    expect(whole).toContain(unrelatedRuling.text)
    expect(whole).not.toContain(rulingsInstruction)
    expect(whole).not.toContain("tree does not yet satisfy")
  })

  it("tells the Claude reviewer to search with rg", () => {
    const brief = reviewBrief({ ...reviewInput, searchWithRg: true })
    expect(brief).toContain(
      "## Searching\n\nSearch the tree with `rg` through Bash.",
    )
    expect(brief.indexOf("## Searching")).toBeLessThan(
      brief.indexOf("## If something is denied"),
    )
  })
})
