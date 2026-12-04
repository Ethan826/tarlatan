// `renderFindingsDraft`: one section per finding, named by the review given,
// with a colon in an id kept whole and an empty list said so.
// Split from findings.test.ts; its full header is in findings.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
import { OpId } from "../../src/domain/ids.ts"
import {
  decodeFindingsBlock,
  renderFindingsDraft,
} from "../../src/format/findings.ts"
import { message, block, twoFindings } from "./findings-fixtures.ts"

describe("renderFindingsDraft", () => {
  const reviewOp = OpId.make("op-review-2")

  it("renders one section per finding, with its file when given", () => {
    const findings = Result.getOrElse(
      decodeFindingsBlock(block("json", twoFindings)),
      () => [],
    )
    expect(renderFindingsDraft(reviewOp, findings)).toBe(
      message(
        "# Findings",
        "",
        "## op-review-2:F1 (blocking)",
        "",
        "File: `src/a.ts`",
        "",
        "Wrong sum.",
        "",
        "## op-review-2:F2 (minor)",
        "",
        "Name is unclear.",
        "",
      ),
    )
  })

  it(
    "names each finding by the review given, so two reviews' F1 " + "differ",
    () => {
      const one = [
        { id: "F1", severity: "minor", file: Option.none(), summary: "S." },
      ]
      expect(renderFindingsDraft(OpId.make("op-a"), one)).toContain(
        "## op-a:F1 (minor)",
      )
      expect(renderFindingsDraft(OpId.make("op-b"), one)).toContain(
        "## op-b:F1 (minor)",
      )
    },
  )

  it("keeps a finding id that holds a colon whole after the op", () => {
    const one = [
      { id: "R2:F1", severity: "minor", file: Option.none(), summary: "S." },
    ]
    expect(renderFindingsDraft(reviewOp, one)).toContain(
      "## op-review-2:R2:F1 (minor)",
    )
  })

  it("says there are no findings for an empty list", () => {
    expect(renderFindingsDraft(reviewOp, [])).toBe(
      message("# Findings", "", "No findings.", ""),
    )
  })
})
