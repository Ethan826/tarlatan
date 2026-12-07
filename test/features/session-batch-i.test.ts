// Batch I of a review and the fold (dogfood-23 owner rulings 5, 17 and 19):
// `ClientChosen` comes first and `ReviewScoped` right after `Intended`, so
// nothing comes between the handoff and the intent, whose tree the line
// takes as the review's; the fold attaches the scope and the departure to
// the attempt, reads a review with no `ReviewScoped` as whole, and keeps
// the last usable review on the line with its tree as the since-last base.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import {
  ChangesRequested,
  Crashed,
  Success,
} from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { scopeOf } from "../../src/features/standing-gate.ts"
import { implemented } from "./command-fixtures.ts"
import {
  chosenFor,
  claudeSince,
  codexWhole,
  reviewBatchI,
  reviewEnd,
} from "./gate-fixtures.ts"
import { reviewTree } from "./line-requests.ts"
import { approved, intended, opId } from "./session-fixtures.ts"
import { Roles } from "../../src/domain/roles.ts"

/** The open session the log folds to, if any. */
const sessionOf = (log: ReadonlyArray<ProjectEvent>) =>
  openSessionOf(foldSession(log).state)

/** Review `n`'s attempt in the folded session. */
const attemptIn = (log: ReadonlyArray<ProjectEvent>, n: number) =>
  Option.flatMap(sessionOf(log), (session) =>
    Option.fromNullishOr(
      session.attempts.find((attempt) => attempt.intent.opId === opId(n)),
    ),
  )

const departure = [...implemented, ...reviewBatchI(2, 1, claudeSince)]
const legacy = [...implemented, ...reviewBatchI(2, 1, codexWhole)]

describe("batch I through the fold", () => {
  it("keeps a departure's handed tree as the reviewed tree", () => {
    const tree = Option.flatMap(sessionOf(departure), (s) => s.reviewedTree)
    expect(tree).toEqual(Option.some(reviewTree(2)))
  })

  it("keeps the legacy shape's handed tree as the reviewed tree", () => {
    const tree = Option.flatMap(sessionOf(legacy), (s) => s.reviewedTree)
    expect(tree).toEqual(Option.some(reviewTree(2)))
  })

  it("would lose the tree with ClientChosen between handoff and intent", () => {
    const misplaced = [
      ...implemented,
      approved(1, Roles.Reviewer, reviewTree(2)),
      chosenFor(2, claudeSince),
      intended(2, Roles.Reviewer),
    ]
    const tree = Option.flatMap(sessionOf(misplaced), (s) => s.reviewedTree)
    expect(tree).toEqual(Option.none())
  })

  it("attaches the departure and the scope to the review's attempt", () => {
    const attempt = attemptIn(departure, 2)
    expect(Option.map(attempt, (a) => a.chosen)).toEqual(
      Option.some(Option.some(chosenFor(2, claudeSince))),
    )
    expect(Option.map(attempt, scopeOf)).toEqual(
      Option.some(ReviewScopes.SinceLast),
    )
  })

  it("records no departure for a flagless review, and its scope whole", () => {
    const attempt = attemptIn(legacy, 2)
    expect(Option.flatMap(attempt, (a) => a.chosen)).toEqual(Option.none())
    expect(
      Option.map(
        Option.flatMap(attempt, (a) => a.scope),
        (s) => s.scope,
      ),
    ).toEqual(Option.some(ReviewScopes.Whole))
  })

  it("reads a review with no ReviewScoped as whole", () => {
    const unscoped = [
      ...implemented,
      approved(1, Roles.Reviewer),
      intended(2, Roles.Reviewer),
    ]
    expect(Option.map(attemptIn(unscoped, 2), scopeOf)).toEqual(
      Option.some(ReviewScopes.Whole),
    )
  })
})

describe("the last usable review on the line", () => {
  it("is none before any review, and the review with its tree after", () => {
    expect(Option.flatMap(sessionOf(implemented), (s) => s.lastReview)).toEqual(
      Option.none(),
    )
    const asked = [...legacy, ...reviewEnd(2, new ChangesRequested())]
    expect(Option.flatMap(sessionOf(asked), (s) => s.lastReview)).toEqual(
      Option.some({ opId: opId(2), tree: reviewTree(2) }),
    )
  })

  it("skips an unusable review", () => {
    const crashed = [...legacy, ...reviewEnd(2, new Crashed({ signal: "X" }))]
    expect(Option.flatMap(sessionOf(crashed), (s) => s.lastReview)).toEqual(
      Option.none(),
    )
    const passed = [...legacy, ...reviewEnd(2, new Success())]
    expect(
      Option.map(
        Option.flatMap(sessionOf(passed), (s) => s.lastReview),
        (r) => r.opId,
      ),
    ).toEqual(Option.some(opId(2)))
  })
})
