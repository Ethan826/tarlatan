// `correctBrief`: the tree, the task, the owner's findings and the prior
// handoff, and the What to do paragraph ending with the check commands in
// order.
// Split from brief.test.ts; its full header is in brief.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Option, String as Str } from "effect"
import { correctBrief } from "../../src/format/brief.ts"
import {
  tree,
  fresh,
  twoCommands,
  twoCommandsLine,
  noRulingsLines,
  withDenials,
  insertedBefore,
} from "./brief-fixtures.ts"
import { correctProgressLines } from "./brief-progress-fixtures.ts"
import {
  incompleteWorkParagraph,
  withIncompleteWork,
} from "./work-incomplete-brief.ts"

describe("correctBrief", () => {
  it("gives the tree, task, the owner's findings and the prior handoff", () => {
    const brief = correctBrief({
      task: "Add a greeting.\n",
      rulings: [],
      findingsFile: "# Findings\n\n## F1 (major)\n\nWrong name.\n",
      priorHandoff: "No changes requested? No: one finding.\n",
      tree,
      checkCommands: [],
    })
    /**
     * The golden corrector brief as it was before dogfood-6b, without the
     * rulings section; the expected brief derives from it.
     */
    const originalCorrect =
      "You are the corrector for one task in this repository.\n" +
      `${fresh}

You correct tree ${tree}. The working directory holds that tree, and
the owner's findings below were made against it.

## Task

Add a greeting.

## Findings to address

# Findings

## F1 (major)

Wrong name.

## Handoff from the previous step

No changes requested? No: one finding.

## What to do

Address each finding in the working directory. Do not commit. End your
reply with a short handoff: what you changed for each finding and what
you left open.
`
    expect(Str.includes("Owner rulings")(originalCorrect)).toBe(false)
    // Dogfood-26 (ruling 10) puts "Progress" before "Task".
    expect(Option.some(brief)).toEqual(
      Option.map(
        Option.flatMap(
          insertedBefore(
            originalCorrect,
            "## Findings to address",
            noRulingsLines,
          ),
          (text) => insertedBefore(text, "## Task", correctProgressLines),
        ),
        (text) => withDenials(withIncompleteWork(text)),
      ),
    )
  })

  it(
    "ends What to do with one line naming the check commands, in order, " +
      "when there are any",
    () => {
      const input = {
        task: "Add a greeting.\n",
        rulings: [],
        findingsFile: "Wrong name.\n",
        priorHandoff: "Done.\n",
        tree,
      }
      const without = correctBrief({ ...input, checkCommands: [] })
      const withCommands = correctBrief({
        ...input,
        checkCommands: twoCommands,
      })
      expect(Option.some(withCommands)).toEqual(
        insertedBefore(without, "## Searching", [twoCommandsLine, ""]),
      )
      expect(withCommands).toContain(
        `you left open.\n\n${incompleteWorkParagraph}\n\n` +
          `${twoCommandsLine}\n\n## Searching\n`,
      )
    },
  )
})
