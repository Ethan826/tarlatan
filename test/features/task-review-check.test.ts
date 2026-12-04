// `session open`'s task-review check and `--settles`'s validation
// (dogfood-18 owner rulings 1, 2, 4 and 13): the usable review at the
// digest is the one recorded last, of the path itself, never unusable, of
// another digest or of another path with the same bytes; a finding is
// settled only by a ruling in force citing its qualified id; the check is
// recorded only when the path has a review or a ruling, or one is
// required; and `required` refuses only when no usable review is there.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option, Result } from "effect"
import type { ProjectEvent } from "../../src/domain/events.ts"
import { OpId } from "../../src/domain/ids.ts"
import {
  ChangesRequested,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import { SessionId } from "../../src/domain/session.ts"
import {
  TaskFindingNotRecorded,
  TaskNotReviewed,
} from "../../src/domain/task-rulings.ts"
import {
  latestUsableReview,
  settledRecorded,
  taskReviewCheck,
} from "../../src/features/task-review-check.ts"
import { usableTaskReview } from "../../src/features/task-review.ts"
import {
  changes,
  clean,
  digestA,
  digestB,
  headA,
  headB,
  intent,
  otherPath,
  record,
  ruling,
  taskPath,
  taskPathUpper,
  unclassified,
} from "./task-ruling-fixtures.ts"

const sessionId = SessionId.make("s-1")
const input = {
  sessionId,
  taskPath,
  taskSha256: digestA,
  headNow: headB,
  required: false,
}
const checkOf = (log: ReadonlyArray<ProjectEvent>, required = false) =>
  taskReviewCheck(log, { ...input, required })
const reviewOpOf = (log: ReadonlyArray<ProjectEvent>) =>
  Option.map(
    latestUsableReview(log, taskPath, digestA),
    (review) => review.recorded.opId,
  )
const unsettledOf = (log: ReadonlyArray<ProjectEvent>) =>
  Result.map(checkOf(log), (outcome) =>
    Option.map(outcome.check, (check) => check.unsettled),
  )

describe("usableTaskReview", () => {
  it("counts Success and ChangesRequested with decoded findings, even a lone blocker, and nothing else", () => {
    expect(
      usableTaskReview(record("op-1", new Success(), Option.some([]))),
    ).toBe(true)
    expect(
      usableTaskReview(
        record("op-1", new ChangesRequested(), Option.some(["BLOCKED"])),
      ),
    ).toBe(true)
    expect(
      usableTaskReview(record("op-1", new ChangesRequested(), Option.none())),
    ).toBe(false)
    expect(
      usableTaskReview(record("op-1", new Unclassified(), Option.none())),
    ).toBe(false)
  })
})

describe("latestUsableReview", () => {
  it("takes the review recorded last, whatever the order of the intents", () => {
    const log = [
      intent({ op: "op-1" }),
      intent({ op: "op-2" }),
      ...Arr.drop(clean({ op: "op-2" }), 1),
      ...Arr.drop(clean({ op: "op-1" }), 1),
    ]
    expect(reviewOpOf(log)).toEqual(Option.some(OpId.make("op-1")))
    const reversed = [
      intent({ op: "op-2" }),
      intent({ op: "op-1" }),
      ...Arr.drop(clean({ op: "op-1" }), 1),
      ...Arr.drop(clean({ op: "op-2" }), 1),
    ]
    expect(reviewOpOf(reversed)).toEqual(Option.some(OpId.make("op-2")))
  })

  it("passes over a newer unusable review, a newer one at another digest and one of another path", () => {
    const log = [
      ...clean({ op: "op-1" }),
      ...unclassified({ op: "op-2" }),
      ...clean({ op: "op-3", digest: digestB }),
      ...clean({ op: "op-4", path: otherPath }),
      intent({ op: "op-5" }),
    ]
    expect(reviewOpOf(log)).toEqual(Option.some(OpId.make("op-1")))
    expect(reviewOpOf(Arr.drop(log, 2))).toEqual(Option.none())
  })

  it("finds a review recorded under another letter case of the path", () => {
    expect(reviewOpOf(clean({ op: "op-1", path: taskPathUpper }))).toEqual(
      Option.some(OpId.make("op-1")),
    )
  })
})

describe("the unsettled findings", () => {
  const review = changes({ op: "op-2" }, ["F1", "F2", "F3"])

  it("leaves out a finding a ruling in force settles, and keeps one named only in a ruling's text", () => {
    const log = [
      ...review,
      ruling({ id: 1, settles: ["op-2:F1"], text: "About op-2:F2." }),
    ]
    expect(unsettledOf(log)).toEqual(
      Result.succeed(Option.some(["op-2:F2", "op-2:F3"])),
    )
  })

  it("keeps a finding settled only by a superseded ruling", () => {
    const log = [
      ...review,
      ruling({ id: 1, settles: ["op-2:F1"] }),
      ruling({ id: 2, supersedes: 1 }),
    ]
    expect(unsettledOf(log)).toEqual(
      Result.succeed(Option.some(["op-2:F1", "op-2:F2", "op-2:F3"])),
    )
  })

  it("matches by qualified id: a ruling settling another review's F1 leaves this review's F1 unsettled", () => {
    const log = [
      ...changes({ op: "op-1", digest: digestB }, ["F1"]),
      ...changes({ op: "op-2" }, ["F1"]),
      ruling({ id: 1, settles: ["op-1:F1"] }),
    ]
    expect(unsettledOf(log)).toEqual(Result.succeed(Option.some(["op-2:F1"])))
  })
})

describe("taskReviewCheck", () => {
  it("records nothing for a path with no review and no ruling when not required, whatever other paths hold", () => {
    expect(
      Result.map(
        checkOf([
          ...clean({ op: "op-1", path: otherPath }),
          ruling({ id: 1, path: otherPath }),
        ]),
        (outcome) => outcome.check,
      ),
    ).toEqual(Result.succeed(Option.none()))
  })

  it("records the check for a path whose only history is one ruling, or one incomplete review", () => {
    const recorded = (log: ReadonlyArray<ProjectEvent>) =>
      Result.map(checkOf(log), (outcome) => Option.isSome(outcome.check))
    expect(recorded([ruling({ id: 1 })])).toEqual(Result.succeed(true))
    expect(recorded([intent({ op: "op-1" })])).toEqual(Result.succeed(true))
  })

  it("records the review's op, recorded HEAD and outcome, the HEAD now and required", () => {
    const checked = Result.map(
      checkOf(changes({ op: "op-2" }, ["F1"]), true),
      (outcome) => outcome.check,
    )
    expect(
      Result.map(
        checked,
        Option.map((check) => [check.review, check.headNow, check.required]),
      ),
    ).toEqual(
      Result.succeed(
        Option.some([
          Option.some({
            opId: OpId.make("op-2"),
            headRevision: headA,
            outcome: new ChangesRequested(),
          }),
          headB,
          true,
        ]),
      ),
    )
  })

  it("refuses when required with no usable review at the digest, and opens with an unsettled one at another HEAD", () => {
    const refused = Result.fail(
      new TaskNotReviewed({ taskPath, taskSha256: digestA }),
    )
    expect(checkOf([], true)).toEqual(refused)
    expect(checkOf([intent({ op: "op-1" })], true)).toEqual(refused)
    expect(checkOf(unclassified({ op: "op-1" }), true)).toEqual(refused)
    expect(
      checkOf(
        [
          intent({ op: "op-1" }),
          record("op-1", new ChangesRequested(), Option.none()),
        ],
        true,
      ),
    ).toEqual(refused)
    expect(checkOf(clean({ op: "op-1", digest: digestB }), true)).toEqual(
      refused,
    )
    expect(checkOf(clean({ op: "op-1", path: otherPath }), true)).toEqual(
      refused,
    )
    expect(
      Result.isSuccess(checkOf(changes({ op: "op-1" }, ["F1"]), true)),
    ).toBe(true)
    expect(
      Result.isSuccess(checkOf(changes({ op: "op-1" }, ["BLOCKED"]), true)),
    ).toBe(true)
  })
})

describe("settledRecorded", () => {
  const settled = (op: string, findingId: string) => ({
    reviewOpId: OpId.make(op),
    findingId,
  })
  const log = [
    ...changes({ op: "op-1", digest: digestB }, ["F1", "R2:F1"]),
    ...changes({ op: "op-9", path: otherPath }, ["F2"]),
    intent({ op: "op-5" }),
  ]
  const refusal = (op: string, findingId: string) =>
    Result.fail(
      new TaskFindingNotRecorded({
        taskPath,
        reviewOpId: OpId.make(op),
        findingId,
      }),
    )

  it("accepts a finding of a recorded review of the path at an earlier digest, a colon in its id included", () => {
    expect(
      settledRecorded(log, taskPath, [
        settled("op-1", "F1"),
        settled("op-1", "R2:F1"),
      ]),
    ).toEqual(Result.void)
  })

  it("refuses another path's review, an intent with no record, a session review's op and an unrecorded finding", () => {
    expect(settledRecorded(log, taskPath, [settled("op-9", "F2")])).toEqual(
      refusal("op-9", "F2"),
    )
    expect(settledRecorded(log, taskPath, [settled("op-5", "F1")])).toEqual(
      refusal("op-5", "F1"),
    )
    expect(settledRecorded(log, taskPath, [settled("s-1-op-2", "F1")])).toEqual(
      refusal("s-1-op-2", "F1"),
    )
    expect(
      settledRecorded(log, taskPath, [
        settled("op-1", "F1"),
        settled("op-1", "F7"),
      ]),
    ).toEqual(refusal("op-1", "F7"))
  })
})
