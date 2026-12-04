// `taskReviewCheck`: what it records for a path with no review, with only a
// ruling, or with a review, and when it refuses for lack of a usable review.
import { describe, it, expect } from "@effect/vitest"
import { Result, Option } from "effect"
import {
  clean,
  otherPath,
  ruling,
  intent,
  changes,
  headA,
  headB,
  taskPath,
  digestA,
  unclassified,
  record,
  digestB,
} from "./task-ruling-fixtures.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { OpId } from "../../src/domain/ids.ts"
import { ChangesRequested } from "../../src/domain/outcomes.ts"
import { TaskNotReviewed } from "../../src/domain/task-rulings.ts"
import { checkOf } from "./task-review-check-fixtures.ts"

describe("taskReviewCheck", () => {
  it(
    "records nothing for a path with no review and no ruling when not " +
      "required, whatever other paths hold",
    () => {
      expect(
        Result.map(
          checkOf([
            ...clean({ op: "op-1", path: otherPath }),
            ruling({ id: 1, path: otherPath }),
          ]),
          (outcome) => outcome.check,
        ),
      ).toEqual(Result.succeed(Option.none()))
    },
  )

  it(
    "records the check for a path whose only history is one ruling, or " +
      "one incomplete review",
    () => {
      const recorded = (log: ReadonlyArray<ProjectEvent>) =>
        Result.map(checkOf(log), (outcome) => Option.isSome(outcome.check))
      expect(recorded([ruling({ id: 1 })])).toEqual(Result.succeed(true))
      expect(recorded([intent({ op: "op-1" })])).toEqual(Result.succeed(true))
    },
  )

  it(
    "records the review's op, recorded HEAD and outcome, the HEAD now " +
      "and required",
    () => {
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
    },
  )

  it(
    "refuses when required with no usable review at the digest, and " +
      "opens with an unsettled one at another HEAD",
    () => {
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
    },
  )
})
