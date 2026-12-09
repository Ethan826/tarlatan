// Dogfood-32 ruling 4, the notice's words: the reviewer's reason, its
// first 300 characters counted in code points (so a character outside the
// Basic Multilingual Plane is never split), and the recovery for each
// review kind, exactly as the owner ruled it: for a session review the
// back-up to the step before the review (it restores the state before the
// review and refunds the round unless `--keep-count`), the checks, then
// the review again; for a task review the checks and the rerun with
// `--include`. Each notice is one line.
//
// New behavior, no base stub: the module is new, so each case fails at
// its import there.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { OpId } from "../../src/domain/ids.ts"
import {
  BackUpToAttempt,
  BackUpToOpen,
} from "../../src/domain/session-commands.ts"
import {
  sessionReviewIncompleteLine,
  sessionReviewRecovery,
  shownIncompleteReason,
  taskReviewIncompleteLine,
  taskReviewRecovery,
} from "../../src/format/incomplete-notice.ts"

const reviewOp = OpId.make("op-review")
const implementOp = OpId.make("op-implement")

/** A character outside the Basic Multilingual Plane: two UTF-16 units. */
const wide = "\u{1D538}"

describe("shownIncompleteReason", () => {
  it("keeps a reason of at most 300 characters whole", () => {
    expect(shownIncompleteReason("a denied read")).toBe("a denied read")
    expect(shownIncompleteReason("x".repeat(300))).toBe("x".repeat(300))
  })

  it("keeps the first 300 code points of a longer reason", () => {
    const reason = `${"a".repeat(299)}${wide}bcd`
    expect(shownIncompleteReason(reason)).toBe(`${"a".repeat(299)}${wide}`)
  })
})

describe("the recovery (owner, F3)", () => {
  it("backs up before a session review, then checks and reviews", () => {
    expect(
      sessionReviewRecovery(new BackUpToAttempt({ opId: implementOp })),
    ).toBe(
      "tl back-up op-implement --note <reason> --attest, which restores " +
        "the state before the review and refunds the round unless " +
        "--keep-count is given; then run the checks the reviewer could " +
        "not and record them with tl check, or tl check waive --note " +
        "<reason>; then tl review --waive --attest.",
    )
    expect(sessionReviewRecovery(new BackUpToOpen())).toContain(
      "tl back-up open --note <reason> --attest,",
    )
  })

  it("reruns a task review with the checks' results included", () => {
    expect(taskReviewRecovery("docs/task.md")).toBe(
      "run the checks the reviewer could not, write their results to a " +
        "file, and run tl task review docs/task.md --include <file>.",
    )
  })
})

describe("the notice lines", () => {
  it("name the review, the shown reason and the recovery on one line", () => {
    const target = new BackUpToAttempt({ opId: implementOp })
    const reason = "r".repeat(310)
    expect(
      sessionReviewIncompleteLine(reviewOp, reason, target, Option.none()),
    ).toBe(
      `The reviewer marked review op-review incomplete: ${"r".repeat(300)}. ` +
        "The review left no findings. " +
        `To complete the review: ${sessionReviewRecovery(target)}`,
    )
    expect(
      taskReviewIncompleteLine(reviewOp, "denied", "t.md", Option.none()),
    ).toBe(
      "The reviewer marked task review op-review incomplete: denied. " +
        "The review left no findings. " +
        `To complete the review: ${taskReviewRecovery("t.md")}`,
    )
  })
})
