// Owner ruling R7 of 2026-12-09, after Pinnule's report of a Claude
// review that stopped because it could not verify a fact its allowed
// commands cannot check: every reviewer's denial rule says that such a
// fact is not a reason to stop; the reviewer names it, as a finding if it
// matters, and continues. The sentence is shared by Claude's review
// brief, the Codex session review brief and the task review brief, and
// is written out here, independently of the source. Counterexamples: the
// sentence in the Codex briefs only, or in Claude's only; the sentence
// placed after the marker's line. New behavior; before R7 no brief holds
// it.
import { describe, expect, it } from "@effect/vitest"
import { Clients } from "../../src/domain/clients.ts"
import { WorktreeClean } from "../../src/domain/events.ts"
import { reviewBrief } from "../../src/format/brief.ts"
import { taskReviewBrief } from "../../src/format/task-review-brief.ts"
import { taskPathLocation } from "./task-review-path-fixtures.ts"
import { reviewInput, tree } from "./brief-fixtures.ts"

/** Ruling R7's sentence, written out, as every reviewer's rule wraps it. */
const unverifiableFact =
  "in your reply and stop. Do not reach the same effect another way.\n" +
  "A task fact you cannot verify with the commands you are allowed is\n" +
  "not a reason to stop: name it in your reply (as a finding if it\n" +
  "matters), and continue.\n"

/** The marker's last line, which still ends every reviewer's rule. */
const markerEnd = "review is not read as passing."

const briefs = [
  { name: "Claude's review brief", text: reviewBrief(reviewInput) },
  {
    name: "the Codex session review brief",
    text: reviewBrief({ ...reviewInput, client: Clients.Codex }),
  },
  {
    name: "the task review brief",
    text: taskReviewBrief({
      ...taskPathLocation,
      client: Clients.Codex,
      task: "Add a greeting.",
      includeCopies: [],
      headRevision: tree,
      worktree: new WorktreeClean(),
      rulings: [],
    }),
  },
]

describe("an unverifiable task fact (owner ruling R7)", () => {
  it.each(briefs)("is not a stop in $name", ({ text }) => {
    expect(text).toContain(unverifiableFact)
    expect(text.indexOf(unverifiableFact)).toBeLessThan(text.indexOf(markerEnd))
  })
})
