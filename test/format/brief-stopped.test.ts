// Dogfood-34 ruling 8 (owner answer Q4), the correction brief after a
// review its reviewer stopped: Claude's and Codex's briefs hold, once, one
// paragraph saying the review stopped before it finished verifying, with
// the reviewer's reason as `status` shows it, its first 300 characters
// escaped by `shownIncompleteReason`; the owner's findings follow it.
// Without a reason, after a review that asked for changes, the brief is the
// one 0.3.3 wrote, byte for byte. Counterexamples: the whole reason; an
// unescaped control character; the paragraph after a usable review; the
// paragraph twice; a paragraph that says more than the stop and its reason,
// such as where the findings came from (F4 of review mxgu14uj-is0agc).
//
// New behavior: at the base (v0.3.3) `correctBrief` takes no
// `stoppedReason` and brief-stopped.ts does not exist, so the file fails at
// its import; the "as before" case is a regression guard.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, String as Str } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { correctBrief } from "../../src/format/brief.ts"
import { stoppedReviewParagraph } from "../../src/format/brief-stopped.ts"
import { shownIncompleteReason } from "../../src/format/incomplete-notice.ts"
import { tree } from "./brief-fixtures.ts"

/**
 * A 400-character reason, ten characters per step, no two steps alike,
 * with a vertical tab and an escape in its first 300 characters.
 */
const longReason =
  "cach\u000b-esc\u001b" +
  Arr.join(
    Arr.makeBy(39, (step) => `r${String(step).padStart(3, "0")}-abcde`),
    "",
  )

/** The reason's characters past the 300th, which no brief may hold. */
const beyondShown = longReason.slice(300)

/** The words that open the paragraph. */
const opens = "The review stopped before it finished verifying."

/** The brief's input, with the owner's findings and no reason. */
const input = {
  task: "Add a greeting.\n",
  rulings: [],
  findingsFile: "# Findings\n\n## op-2:F1 (major)\n\nWrong name.\n",
  priorHandoff: "Wrote the greeting.\n",
  tree,
  checkCommands: [],
}

/** How many times `part` occurs in `text`. */
const occurrences = (text: string, part: string) =>
  Arr.length(Str.split(text, part)) - 1

describe("the correction brief after a stopped review (ruling 8)", () => {
  it.each([Clients.Claude, Clients.Codex])(
    "%s's brief holds the paragraph once, with the reason shown",
    (client) => {
      const brief = correctBrief({
        ...input,
        client,
        stoppedReason: longReason,
      })
      const paragraph = stoppedReviewParagraph(longReason)
      expect(longReason).toHaveLength(400)
      expect(occurrences(brief, paragraph)).toBe(1)
      expect(occurrences(brief, opens)).toBe(1)
      expect(paragraph).toBe(
        `${opens} The reviewer's reason: ${shownIncompleteReason(longReason)}`,
      )
      expect(paragraph).toContain("cach\\u{b}-esc\\u{1b}r000-abcde")
      expect(brief).not.toContain(beyondShown)
      expect(brief).not.toContain("\u000b")
      expect(brief).not.toContain("\u001b")
      expect(brief).toContain(
        `## Findings to address\n\n${paragraph}\n\n# Findings\n`,
      )
    },
  )

  it.each([Clients.Claude, Clients.Codex])(
    "%s's brief after a review that asked for changes is as before",
    (client) => {
      const brief = correctBrief({ ...input, client })
      expect(brief).not.toContain(opens)
      expect(brief).toContain(`## Findings to address\n\n${input.findingsFile}`)
      expect(correctBrief({ ...input, client, stoppedReason: "r" })).toBe(
        Str.replace(
          `## Findings to address\n\n`,
          `## Findings to address\n\n${stoppedReviewParagraph("r")}\n\n`,
        )(brief),
      )
    },
  )
})
