// `session open`'s task-review check and `--settles`'s validation
// (dogfood-18 owner rulings 1, 2, 4 and 13): the usable review at the
// digest is the one recorded last, of the path itself, never unusable, of
// another digest or of another path with the same bytes; a finding is
// settled only by a ruling in force citing its qualified id; the check is
// recorded only when the path has a review or a ruling, or one is
// required; and `required` refuses only when no usable review is there.
import { describe, it, expect } from "@effect/vitest"
import { usableTaskReview } from "../../src/features/task-review-log.ts"
import {
  record,
  intent,
  clean,
  unclassified,
  digestB,
  otherPath,
  taskPathUpper,
  taskPath,
  digestA,
} from "./task-ruling-fixtures.ts"
import {
  Success,
  ChangesRequested,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import { Option, Array as Arr } from "effect"
import { OpId } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { latestUsableReview } from "../../src/features/task-review-check.ts"

const reviewOpOf = (log: ReadonlyArray<ProjectEvent>) =>
  Option.map(
    latestUsableReview(log, taskPath, digestA),
    (review) => review.recorded.opId,
  )

describe("usableTaskReview", () => {
  it(
    "counts Success and ChangesRequested with decoded findings, even a " +
      "lone blocker, and nothing else",
    () => {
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
    },
  )
})

describe("latestUsableReview", () => {
  it(
    "takes the review recorded last, " + "whatever the order of the intents",
    () => {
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
    },
  )

  it(
    "passes over a newer unusable review, a newer one at another digest " +
      "and one of another path",
    () => {
      const log = [
        ...clean({ op: "op-1" }),
        ...unclassified({ op: "op-2" }),
        ...clean({ op: "op-3", digest: digestB }),
        ...clean({ op: "op-4", path: otherPath }),
        intent({ op: "op-5" }),
      ]
      expect(reviewOpOf(log)).toEqual(Option.some(OpId.make("op-1")))
      expect(reviewOpOf(Arr.drop(log, 2))).toEqual(Option.none())
    },
  )

  it("finds a review recorded under another letter case of the path", () => {
    expect(reviewOpOf(clean({ op: "op-1", path: taskPathUpper }))).toEqual(
      Option.some(OpId.make("op-1")),
    )
  })
})
