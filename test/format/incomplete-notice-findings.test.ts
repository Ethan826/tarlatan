// Owner ruling R3 (dogfood-33), the notice's words: after the reviewer's
// reason, a session review's and a task review's notice name the file
// that keeps the findings the stopped review reported, as one shell word
// on one line, or say that the review left no findings; the recovery
// follows. Counterexamples: the path left out; a path with a space split
// in two; a line feed in the path breaking the line; the no-findings
// sentence missing when no file was written. New behavior. Since
// dogfood-34 (ruling 9) the session review's recovery with a kept file
// names the correction from it before the back-up (the first case's
// golden; incomplete-recovery-correct.test.ts has the rest).
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { OpId } from "../../src/domain/ids.ts"
import { BackUpToAttempt } from "../../src/domain/session-commands.ts"
import {
  sessionReviewIncompleteLine,
  sessionReviewRecovery,
  taskReviewIncompleteLine,
  taskReviewRecovery,
} from "../../src/format/incomplete-notice.ts"

const reviewOp = OpId.make("op-review")
const target = new BackUpToAttempt({ opId: OpId.make("op-implement") })

/** A session review's incomplete-findings file. */
const sessionFile = "/state/s-1.op-review.incomplete-findings.md"

/** A task review's incomplete-findings file. */
const taskFile = "/state/task-review.op-review.incomplete-findings.md"

describe("the notice names the incomplete-findings file (ruling R3)", () => {
  it("a session review names the file before the recovery", () => {
    expect(
      sessionReviewIncompleteLine(
        reviewOp,
        "denied",
        target,
        Option.some(sessionFile),
      ),
    ).toBe(
      "The reviewer marked review op-review incomplete: denied. " +
        `The findings it reported are kept in ${sessionFile}. ` +
        "To complete the review: edit the kept findings to those to " +
        `correct, then tl correct --findings ${sessionFile} --waive ` +
        `--attest; or ${sessionReviewRecovery(target)}`,
    )
  })

  it("a task review names the file before the recovery", () => {
    expect(
      taskReviewIncompleteLine(
        reviewOp,
        "denied",
        "t.md",
        Option.some(taskFile),
      ),
    ).toBe(
      "The reviewer marked task review op-review incomplete: denied. " +
        `The findings it reported are kept in ${taskFile}. ` +
        `To complete the review: ${taskReviewRecovery("t.md")}`,
    )
  })

  it("says the review left no findings when no file was written", () => {
    expect(
      sessionReviewIncompleteLine(reviewOp, "denied", target, Option.none()),
    ).toBe(
      "The reviewer marked review op-review incomplete: denied. " +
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

  it("names a path with a space or a line feed as one word on one line", () => {
    const line = sessionReviewIncompleteLine(
      reviewOp,
      "denied",
      target,
      Option.some("/my state/two\nlines.md"),
    )
    expect(line).not.toContain("\n")
    expect(line).toContain("kept in $'/my state/two\\x0Alines.md'. ")
  })
})
