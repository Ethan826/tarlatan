// `reviewBrief`: the golden brief with its rulings section and stop rule, an
// empty changed-path list and an empty handoff said so, the findings shape the
// decoder accepts, and no check commands.
// Split from brief.test.ts; its full header is in brief.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option, Result, String as Str } from "effect"
import { reviewBrief } from "../../src/format/brief.ts"
import { decodeFindingsBlock } from "../../src/format/findings.ts"
import {
  tree,
  base,
  fresh,
  noRulingsLines,
  insertedBefore,
  reviewInput,
} from "./brief-fixtures.ts"

/** The sentence dogfood-6b adds to the review brief's rulings section (its
 * ruling 7). */
const rulingsSettleLine =
  "A ruling settles its point. A finding that contradicts a ruling must cite " +
  "the ruling's id " +
  "and say why the ruling does not cover the case, or be left out."

/** The lines dogfood-18 adds to the review brief just before "Your reply": the
 * stop rule (its ruling 6), with the routing of a denied read and the
 * incomplete-review marker since dogfood-26 (its ruling 11). */
const stopRuleLines = [
  "## If something is denied",
  "",
  "If a read is denied, that is routing, not a stop: read the same file",
  "with another command you are allowed, or with your file-reading tool.",
  "If the effect itself is denied (a path outside the working directory,",
  "a protected path, the purpose of a refused command), quote the denial",
  "in your reply and stop. Do not reach the same effect another way.",
  "A task fact you cannot verify with the commands you are allowed is",
  "not a reason to stop: name it in your reply (as a finding if it",
  "matters), and continue.",
  "A warning that a tool could not write a temporary or cache file, when",
  "the command still ran and printed its result, is not a denial: note it",
  "in your reply and continue. If you stop before the review is done,",
  "write the line `Review incomplete: <reason>` on its own line, outside",
  "any fence or quote, directly before your final JSON block, so the",
  "review is not read as passing.",
  "",
]

/**
 * The golden review brief as it was before dogfood-6, without the line
 * on distinct ids, and with dogfood-39's one-block wording (ruling 5:
 * "exactly one" and the last line). The expected brief derives from it
 * below, so every byte of it stays pinned.
 */
const originalReview = `You are the reviewer for one task in this repository.
${fresh}

You review tree ${tree}, a snapshot of the working directory, against
base revision ${base}. The working directory holds that tree. Do not
change anything in it.

## Coverage

The tree covers tracked files and untracked files that git does not
ignore. It does not cover ignored files, empty directories, anything
outside the working directory, or the git directory.

## Task

Add a greeting.

## Changed paths

From \`git diff-tree -r --name-status\` between the base revision and the
tree, each path as a JSON string:

- M "src/a b.ts"
- R100 "old" -> "new\\nline"

## Handoff from the previous step

Added greet().

## Your reply

Review the changes against the task. End your reply with exactly one fenced code
block tagged json that holds an array of findings. Each finding is an
object with "id", "severity", an optional "file" and "summary", and
every value is a non-empty string. For example:

\`\`\`json
[
  {
    "id": "F1",
    "severity": "major",
    "file": "src/example.ts",
    "summary": "What is wrong, and why."
  }
]
\`\`\`

An empty array, [], means you request no changes.
A reply with more than one json block is not read.
`

/** The one line dogfood-6 adds to the review brief (its ruling 6). */
const distinctIdsLine =
  `Each finding's "id" must be distinct from every ` + `other finding's id.`

/** The line of `originalReview` the new line goes before. */
const emptyArrayLine = "An empty array, [], means you request no changes."

const originalLines = Str.split(originalReview, "\n")

/**
 * `originalReview` with `distinctIdsLine` inserted as a line of its own
 * just before `emptyArrayLine`, and nothing else changed; none if
 * `originalReview` has no such line.
 */
const expectedReview = Option.map(
  Option.flatMap(
    Arr.findFirstIndex(originalLines, (line) => line === emptyArrayLine),
    (index) => Arr.insertAt(originalLines, index, distinctIdsLine),
  ),
  Arr.join("\n"),
)

/**
 * `expectedReview` with dogfood-6b's rulings section, `None.` and the
 * closing sentence, inserted just before "## Changed paths", and
 * dogfood-18's stop rule just before "## Your reply", and nothing else
 * changed.
 */
const expectedReviewWithRulings = Option.flatMap(
  Option.flatMap(expectedReview, (text) =>
    insertedBefore(text, "## Changed paths", [
      ...noRulingsLines,
      rulingsSettleLine,
      "",
    ]),
  ),
  (text) => insertedBefore(text, "## Your reply", stopRuleLines),
)

describe("reviewBrief", () => {
  it("states tree, base, coverage, changes, handoff; asks for findings", () => {
    expect(Arr.contains(originalLines, distinctIdsLine)).toBe(false)
    expect(Str.includes("Owner rulings")(originalReview)).toBe(false)
    expect(Option.some(reviewBrief(reviewInput))).toEqual(
      expectedReviewWithRulings,
    )
  })

  it("says so when no path changed", () => {
    expect(reviewBrief({ ...reviewInput, changedPaths: [] })).toContain(
      "## Changed paths\n\n" +
        "No path changed between the base revision and the tree.\n",
    )
  })

  it("marks an empty handoff as empty", () => {
    expect(reviewBrief({ ...reviewInput, lastHandoff: "" })).toContain(
      "## Handoff from the previous step\n\n(empty)\n",
    )
  })

  it("asks for exactly the shape the findings decoder accepts", () => {
    expect(decodeFindingsBlock(reviewBrief(reviewInput))).toEqual(
      Result.succeed([
        {
          id: "F1",
          severity: "major",
          file: Option.some("src/example.ts"),
          summary: "What is wrong, and why.",
        },
      ]),
    )
  })

  it("decodes a reply in that shape, and [] as no findings", () => {
    const reply = (body: string) =>
      `Looks fine.\n\n\`\`\`json\n${body}\n\`\`\`\n`
    const one = '[{ "id": "R1", "severity": "minor", "summary": "Typo." }]'
    expect(decodeFindingsBlock(reply(one))).toEqual(
      Result.succeed([
        { id: "R1", severity: "minor", file: Option.none(), summary: "Typo." },
      ]),
    )
    expect(decodeFindingsBlock(reply("[]"))).toEqual(Result.succeed([]))
  })
})

describe("the review brief", () => {
  it("takes no check commands", () => {
    expect(reviewBrief(reviewInput)).not.toContain("check commands")
  })
})
