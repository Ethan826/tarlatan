// The briefs each client receives (plan "Profiles, environment and
// briefs", "Snapshot identity and raw checks"): exact text built only
// from the recorded inputs passed in. Dogfood-18 (its ruling 6) adds the
// "Denials" section after "What to do" in the implement and correct
// briefs and the stop rule before "Your reply" in the review brief; the
// goldens below add exactly those and keep every other byte pinned.
import { describe, expect, it } from "@effect/vitest"
import { Option, String as Str } from "effect"
import {
  correctBrief,
  implementBrief,
  reviewBrief,
} from "../../src/format/brief.ts"
import {
  tree,
  base,
  single,
  fresh,
  twoCommands,
  twoCommandsLine,
  noRulingsLines,
  withDenials,
  insertedBefore,
  reviewInput,
} from "./brief-fixtures.ts"
import { implementProgressLines } from "./brief-progress-fixtures.ts"
import {
  incompleteWorkParagraph,
  withIncompleteWork,
} from "./work-incomplete-brief.ts"

/**
 * The golden implementer brief as it was before dogfood-6b, without the
 * rulings section. The expected brief derives from it, so every byte of
 * it stays pinned.
 */
const originalImplement =
  "You are the implementer for one task in this repository.\n" +
  `${fresh}

## Task

Add a greeting.

## What to do

Carry out the task in the working directory. Do not commit. End your
reply with a short handoff: what you changed, what you left undone, and
what the reviewer should check.
`

describe("implementBrief", () => {
  it("gives the task and asks for a handoff", () => {
    expect(Str.includes("Owner rulings")(originalImplement)).toBe(false)
    expect(
      Option.some(
        implementBrief({
          task: "Add a greeting.\n",
          rulings: [],
          checkCommands: [],
        }),
      ),
    ).toEqual(
      Option.map(
        Option.flatMap(
          insertedBefore(originalImplement, "## What to do", noRulingsLines),
          // Dogfood-26 (ruling 10) puts "Progress" before "Task".
          (text) => insertedBefore(text, "## Task", implementProgressLines),
        ),
        (text) => withDenials(withIncompleteWork(text)),
      ),
    )
  })

  it("marks an empty task file as empty", () => {
    expect(
      implementBrief({ task: "", rulings: [], checkCommands: [] }),
    ).toContain("## Task\n\n(empty)\n")
  })

  it(
    "ends What to do with one line naming the check commands, in order, " +
      "when there are any",
    () => {
      const without = implementBrief({
        task: "Add a greeting.\n",
        rulings: [],
        checkCommands: [],
      })
      const withCommands = implementBrief({
        task: "Add a greeting.\n",
        rulings: [],
        checkCommands: twoCommands,
      })
      expect(Option.some(withCommands)).toEqual(
        insertedBefore(without, "## Searching", [twoCommandsLine, ""]),
      )
      expect(withCommands).toContain(
        `what the reviewer should check.\n\n${incompleteWorkParagraph}\n\n` +
          `${twoCommandsLine}\n\n` +
          "## Searching\n",
      )
    },
  )

  it("names a single check command alone", () => {
    expect(
      implementBrief({
        task: "Add a greeting.\n",
        rulings: [],
        checkCommands: ["bun run verify"],
      }),
    ).toContain(
      "\n\nYou may run these check commands with the Bash tool, each exactly " +
        "as written: `bun run verify`. They run",
    )
  })
})

describe("briefs hold only their inputs", () => {
  const marked = {
    task: "TASK-MARK",
    lastHandoff: "HANDOFF-MARK",
    priorHandoff: "PRIOR-MARK",
    findingsFile: "FINDINGS-MARK",
    changed: "PATH-MARK",
  }
  const without = (text: string, given: ReadonlyArray<string>) =>
    given.reduce((rest, each) => rest.split(each).join(""), text)
  const strayInput = /MARK|[0-9a-f]{40}/

  it("leaves no other input or object id once its own are removed", () => {
    const implement = implementBrief({
      task: marked.task,
      rulings: [],
      checkCommands: [],
    })
    const review = reviewBrief({
      ...reviewInput,
      task: marked.task,
      lastHandoff: marked.lastHandoff,
      changedPaths: [single("A", marked.changed)],
    })
    const correct = correctBrief({
      ...marked,
      rulings: [],
      tree,
      checkCommands: [],
    })
    expect(without(implement, [marked.task])).not.toMatch(strayInput)
    const reviewGiven = [
      marked.task,
      marked.lastHandoff,
      marked.changed,
      tree,
      base,
    ]
    const correctGiven = [
      marked.task,
      marked.findingsFile,
      marked.priorHandoff,
      tree,
    ]
    expect(without(review, reviewGiven)).not.toMatch(strayInput)
    expect(without(correct, correctGiven)).not.toMatch(strayInput)
  })
})
