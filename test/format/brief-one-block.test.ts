// Dogfood-39 ruling 5: every brief that embeds the findings block format
// (the Claude and the Codex session review briefs and the task review
// brief) asks for exactly one fenced json block and says a reply with
// more than one is not read, each once, with the old wording gone. The
// briefs' full texts are pinned in brief-review.test.ts and
// review-tmpdir-briefs.test.ts. Counterexample: one brief kind left with
// the old text. New behavior; at the base no brief holds either sentence.
import { describe, expect, it } from "@effect/vitest"
import { Clients } from "../../src/domain/clients.ts"
import { WorktreeClean } from "../../src/domain/events.ts"
import { reviewBrief } from "../../src/format/brief.ts"
import { taskReviewBrief } from "../../src/format/task-review-brief.ts"
import { taskPathLocation } from "./task-review-path-fixtures.ts"
import { reviewInput, tree } from "./brief-fixtures.ts"

/** The request for one block, as it opens the format. */
const exactlyOne = "End your reply with exactly one fenced code\n"

/** The rule on a reply with more than one block, the format's last line. */
const notRead = "\nA reply with more than one json block is not read."

/** The old request, which the ruling replaces. */
const oldRequest = "End your reply with a fenced code\n"

/** Each brief kind that embeds the format, by name. */
const briefs: ReadonlyArray<readonly [string, string]> = [
  ["the Claude session review brief", reviewBrief(reviewInput)],
  [
    "the Codex session review brief",
    reviewBrief({ ...reviewInput, client: Clients.Codex }),
  ],
  [
    "the task review brief",
    taskReviewBrief({
      ...taskPathLocation,
      client: Clients.Codex,
      task: "Add a greeting.",
      includeCopies: [],
      headRevision: tree,
      worktree: new WorktreeClean(),
      rulings: [],
    }),
  ],
]

/** How many times `part` occurs in `text`. */
const occurrences = (text: string, part: string) => text.split(part).length - 1

describe("the findings block format asks for one block (ruling 5)", () => {
  it.each(briefs)("%s states the one-block rule once", (_, brief) => {
    expect({
      exactlyOne: occurrences(brief, exactlyOne),
      notRead: occurrences(brief, notRead),
      oldRequest: occurrences(brief, oldRequest),
    }).toEqual({ exactlyOne: 1, notRead: 1, oldRequest: 0 })
  })
})
