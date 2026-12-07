// The current-tree model's coverage flags (dogfood-22 review 5 F1, carried
// to dogfood-23 as owner ruling 13): a review's flag needs a usable review
// and two known, different trees; so does a restore's, the usable review on
// the line before it (correction finding F2). A flag raised on an unusable
// review, an unknown tree or two equal trees would let the property pass
// without exercising the fold.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import type { Revision } from "../../src/domain/ids.ts"
import {
  ChangesRequested,
  Crashed,
  type StepOutcome,
  Success,
} from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import { keptAtEnd } from "./line-kept-trees.ts"
import { backUpRequested, endTree, toOpen } from "./line-requests.ts"
import { initialModel, type ModelAttempt } from "./session-model-state.ts"
import { TreeCoverage, type TreeModel } from "./session-model-tree.ts"
import { reviewCovers } from "./session-model-tree-launch.ts"
import { restoreCovers } from "./session-model-tree-restore.ts"
import { treeA, treeB } from "./session-fixtures.ts"

/** Review 2, launched from attempt 1, finished with `outcome`. */
const reviewWith = (outcome: StepOutcome): ModelAttempt => ({
  n: 2,
  role: Roles.Reviewer,
  parent: Option.some(1),
  outcome: Option.some(outcome),
  withdrawn: false,
  reviewedBefore: Option.none(),
  reviewedAt: Option.none(),
})

/** The tree model with `expected` current before the step. */
const before = (expected: Option.Option<Revision>): TreeModel => ({
  base: initialModel,
  expected,
  changes: 0,
})

/** The base model after review 2 kept its end on `tree`. */
const keptOn = (tree: Revision) => ({
  ...initialModel,
  events: [...initialModel.events, keptAtEnd(2, tree)],
})

/**
 * The tree model with `expected` current and `attempts` made, the line's
 * position at `position` (dogfood-24 owner ruling 10: the line is the
 * chain of parents from it).
 */
const withAttempts = (
  expected: Option.Option<Revision>,
  attempts: ReadonlyArray<ModelAttempt>,
  position: Option.Option<number> = Option.some(2),
): TreeModel => ({
  base: { ...initialModel, attempts, position },
  expected,
  changes: 0,
})

const usableReview = reviewWith(new ChangesRequested())

/** Implementation 1 from the open, finished with success. */
const implementation: ModelAttempt = {
  n: 1,
  role: Roles.Implementer,
  parent: Option.none(),
  outcome: Option.some(new Success()),
  withdrawn: false,
  reviewedBefore: Option.none(),
  reviewedAt: Option.none(),
}

describe("the current-tree model's coverage flags (ruling 13)", () => {
  it("counts a usable review whose kept end differs from a known tree", () => {
    const known = before(Option.some(treeA))
    expect(reviewCovers(known, keptOn(endTree(2)), usableReview)).toEqual([
      TreeCoverage.ReviewEndDiffers,
    ])
  })

  it("does not count an unusable review", () => {
    const crashed = reviewWith(new Crashed({ signal: "SIGKILL" }))
    expect(
      reviewCovers(before(Option.some(treeA)), keptOn(endTree(2)), crashed),
    ).toEqual([])
  })

  it("does not count a review when the tree before it is unknown", () => {
    expect(
      reviewCovers(before(Option.none()), keptOn(endTree(2)), usableReview),
    ).toEqual([])
  })

  it("does not count a review whose kept end equals the tree before it", () => {
    expect(
      reviewCovers(before(Option.some(treeA)), keptOn(treeA), usableReview),
    ).toEqual([])
  })

  it("counts a restore only between two known, different trees", () => {
    const answered = Option.some(backUpRequested(toOpen))
    const reviewed = [usableReview]
    expect(
      restoreCovers(withAttempts(Option.some(treeB), reviewed), answered),
    ).toEqual([TreeCoverage.BackUpTreeDiffers])
    expect(
      restoreCovers(withAttempts(Option.none(), reviewed), answered),
    ).toEqual([])
    expect(
      restoreCovers(withAttempts(Option.some(treeA), reviewed), answered),
    ).toEqual([])
  })

  // Correction finding F2: two known, different trees are not enough; the
  // line before the restore must hold a usable review.
  it("does not count a restore on a line with no usable review", () => {
    const answered = Option.some(backUpRequested(toOpen))
    const known = Option.some(treeB)
    const crashed = reviewWith(new Crashed({ signal: "SIGKILL" }))
    const withdrawn = { ...usableReview, withdrawn: true }
    expect(restoreCovers(before(known), answered)).toEqual([])
    const covers = (attempts: ReadonlyArray<ModelAttempt>) =>
      restoreCovers(withAttempts(known, attempts), answered)
    expect(covers([crashed])).toEqual([])
    expect(covers([withdrawn])).toEqual([])
  })

  // Dogfood-24 owner ruling 10: membership of the current line, not of the
  // attempts made. A back-up to implementation 1 superseded review 2, which
  // is usable and not withdrawn, and the trees are known and different.
  it("does not count a restore whose only usable review is superseded", () => {
    const answered = Option.some(backUpRequested(toOpen))
    const superseded = withAttempts(
      Option.some(treeB),
      [implementation, usableReview],
      Option.some(1),
    )
    expect(restoreCovers(superseded, answered)).toEqual([])
    const onLine = withAttempts(Option.some(treeB), [
      implementation,
      usableReview,
    ])
    expect(restoreCovers(onLine, answered)).toEqual([
      TreeCoverage.BackUpTreeDiffers,
    ])
  })
})
