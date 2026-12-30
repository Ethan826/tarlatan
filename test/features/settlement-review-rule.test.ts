// `review` after a settlement (dogfood-56 ruling 1, fact 9): while a
// review that asked for changes awaits its correction, a settlement that
// awaits a review of one of its findings lets `review` run, as an overrule
// does; the schedule stays the between review on the between scope, under
// a policy whose between and gate clients differ, and `close --finished`
// stays refused. The same holds when both findings have one, and when one
// is settled and the other overruled, where the schedule is the one the
// overrules alone give. A change that undoes the settling change, and a
// change with no settlement, leave `review` refused. Counterexamples: a
// rule that asks for every finding to be settled; a review that passes
// because of a settlement; a change with no settlement that allows it.
// The rule reads the settlement's state, not `awaitingSettlement`, so an
// overrule elsewhere of the finding changes nothing (R5): after a second
// review and a back-up to the raising review, `review` runs, and the same
// log without its `FindingSettled` refuses it. The same review through
// `next` and the launch, under the default policy, is in
// test/facade/cli-settles-review.test.ts (review my7pzfyl-g3mm42 F5).
import { describe, expect, it } from "@effect/vitest"
import { Option, Schema } from "effect"
import { defaultPolicy } from "../../src/domain/client-policy.ts"
import {
  FindingOverruledElsewhere,
  FindingSettled,
} from "../../src/domain/events.ts"
import type { Revision } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { CloseKinds, Review, SessionClose } from "../../src/domain/session.ts"
import { SnapshotObserved } from "../../src/features/command-checks.ts"
import { Allowed, allowed } from "../../src/features/command-rules.ts"
import { scheduledReviewOf } from "../../src/features/review-schedule.ts"
import { foldSession } from "../../src/features/session.ts"
import { good } from "./command-fixtures.ts"
import { loggedChange } from "./line-changes.ts"
import { backUpOn, toAttempt } from "./line-requests.ts"
import { overruled, ruled, rulingId } from "./rulings-fixtures.ts"
import { opId, sessionId } from "./session-fixtures.ts"
import {
  implemented,
  reviewOn,
  settledBy,
  settlingChange,
  trees,
} from "./settlement-cases.ts"

const { e1, b } = trees

/** Review 2 asked for changes with two findings, F1 and F2, on E1. */
const twoFindings = [
  ...implemented,
  ...reviewOn(2, 1, e1, undefined, ["F1", "F2"]),
]

/** The checks of a command run with the worktree on `tree`. */
const on = (tree: Revision) => ({
  ...good,
  snapshot: new SnapshotObserved({
    check: { tree, passedRawChecks: true, driftPaths: [] },
  }),
})

/** Whether `review` may run after `events`, the worktree on `tree`. */
const reviewAllowed = (events: ReadonlyArray<ProjectEvent>, tree: Revision) =>
  Schema.is(Allowed)(
    allowed(new Review({}), foldSession(events).state, on(tree)),
  )

/** Whether `close --finished` may run after `events`. */
const closeAllowed = (events: ReadonlyArray<ProjectEvent>) =>
  Schema.is(Allowed)(
    allowed(
      new SessionClose({ how: CloseKinds.Finished }),
      foldSession(events).state,
      on(b),
    ),
  )

/** The review the schedule names after `events`. */
const scheduled = (events: ReadonlyArray<ProjectEvent>) =>
  scheduledReviewOf(foldSession(events).state)

/** The between review of the default policy. */
const between = {
  client: defaultPolicy.review.between,
  scope: defaultPolicy.review.betweenScope,
}

describe("review after a settlement awaiting a review (fact 9)", () => {
  it("runs, scheduled as the between review, and close stays refused", () => {
    expect(defaultPolicy.review.between).not.toEqual(defaultPolicy.review.gate)
    const settled = [...twoFindings, ...settlingChange(1, e1, b, 2)]
    expect(reviewAllowed(twoFindings, b)).toBe(false)
    expect(reviewAllowed(settled, b)).toBe(true)
    expect(scheduled(settled)).toEqual(Option.some(between))
    expect(scheduled(settled)).toEqual(scheduled(twoFindings))
    expect(closeAllowed(settled)).toBe(false)
  })

  it("runs when both findings have one, and passes nothing", () => {
    const both = [
      ...twoFindings,
      ...settlingChange(1, e1, b, 2),
      settledBy(1, 2, "F2"),
    ]
    expect(reviewAllowed(both, b)).toBe(true)
    expect(scheduled(both)).toEqual(scheduled(twoFindings))
    expect(closeAllowed(both)).toBe(false)
  })

  it("keeps the overrules' schedule when one is settled, one overruled", () => {
    const mixed = [
      ...twoFindings,
      ...overruled(2, "F2", 1),
      ...settlingChange(1, e1, b, 2),
    ]
    const overrulesAlone = [
      ...twoFindings,
      ...overruled(2, "F2", 1),
      ...loggedChange(1, e1, b),
    ]
    expect(reviewAllowed(mixed, b)).toBe(true)
    expect(scheduled(mixed)).toEqual(scheduled(overrulesAlone))
    expect(closeAllowed(mixed)).toEqual(closeAllowed(overrulesAlone))
  })

  it("is refused again once a change undoes the settling change", () => {
    const undone = [
      ...twoFindings,
      ...settlingChange(1, e1, b, 2),
      ...loggedChange(2, b, e1),
    ]
    expect(reviewAllowed(undone, e1)).toBe(false)
  })

  it("runs after an elsewhere overrule and a back-up to its review", () => {
    const elsewhere = new FindingOverruledElsewhere({
      sessionId,
      reviewOpId: opId(2),
      findingId: "F1",
      rulingId: rulingId(1),
      note: "Settled by a change.",
    })
    const withSettlement = [
      ...implemented,
      ...reviewOn(2, 1, e1),
      ...settlingChange(1, e1, b, 2),
      ...reviewOn(3, 2, b),
      ruled(1),
      elsewhere,
      ...backUpOn(toAttempt(2), b),
    ]
    expect(reviewAllowed(withSettlement, b)).toBe(true)
    expect(
      reviewAllowed(
        withSettlement.filter((event) => !Schema.is(FindingSettled)(event)),
        b,
      ),
    ).toBe(false)
  })

  it("is refused after a change with no settlement", () => {
    const plain = [...twoFindings, ...loggedChange(1, e1, b)]
    expect(reviewAllowed(plain, b)).toBe(false)
    expect(plain.some(Schema.is(FindingSettled))).toBe(false)
  })
})
