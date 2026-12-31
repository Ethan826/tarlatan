// Why an awaiting settlement's review does not count (dogfood-57 ruling 2,
// fact 4), as the session fold gives it: each reason on its own case with
// the review it names; the fourth with a running edit, an interrupted one,
// one that ended unusable and a pending restore; the later of two usable
// reviews explained; a later unusable review passed over; a review that a
// back-up took off the line, and one with no tree recorded, giving no
// reason; a review launched after the change whose list at launch lacks it
// explained all the same; for each two neighbors that can both hold, the
// first given; and another tree given while the worktree is untrusted
// (review my9kjgqb-l9h6k6 F5). With no review after the change, or a
// settlement in force, there is no reason. Counterexamples: one reason for
// all; a reason beside a settlement in force; "another tree" given because
// the current tree is unknown after an unusable correction.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Match, Option } from "effect"
import { ChangesRequested, Success } from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import type { SettlementState } from "../../src/domain/settlement-events.ts"
import type { NotCounted } from "../../src/domain/settlement-not-counted.ts"
import { endedByTheOwner } from "./line-batches.ts"
import { loggedChange } from "./line-changes.ts"
import { batchI, keptAtEnd } from "./line-kept-trees.ts"
import { backUpOn, toAttempt } from "./line-requests.ts"
import {
  correctionOn,
  correctionRunning,
  crashed,
  filedRecorded,
  raised,
  reviewEnding,
  reviewOn,
  settling,
  settlingChange,
  settlementsOf,
  trees,
} from "./settlement-cases.ts"
import { finished, launched, reported } from "./session-fixtures.ts"

const { e1, a, b, d } = trees

/**
 * Each settlement's state after `events`, with the reason of an awaiting
 * one as its tag and review, or "none" when it has no reason.
 */
const reasonsAfter = (
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<string> =>
  Arr.map(settlementsOf(events), (shown) => reasonText(shown.state))

/** A state with its reason, as the cases expect it. */
const reasonText = (state: SettlementState): string =>
  Match.valueTags(state, {
    SettlementInForce: (inForce) => `in force, ${inForce.reviewOpId}`,
    SettlementAwaiting: (awaiting) =>
      Option.match(awaiting.notCounted, {
        onNone: () => "awaiting, none",
        onSome: (reason) =>
          `awaiting, ${reasonName(reason)} ${reason.reviewOpId}`,
      }),
    SettlementLapsed: () => "lapsed",
  })

/** A reason's name, as the cases expect it. */
const reasonName = (reason: NotCounted): string =>
  Match.valueTags(reason, {
    ReviewGivenOtherTree: () => "ReviewGivenOtherTree",
    ReviewEndNotKept: () => "ReviewEndNotKept",
    ReviewEndMoved: () => "ReviewEndMoved",
    WorktreeUntrusted: () => "WorktreeUntrusted",
  })

/** Review 3 covers change 1 on B. */
const covered = [...settling, ...reviewOn(3, 2, b)]

/** Review 3 of B, its end not kept. */
const notKept = [...settling, ...reviewEnding(3, 2, b, Option.none())]

/** Review 3 of B, its end kept on D. */
const moved = [...settling, ...reviewEnding(3, 2, b, Option.some(d))]

/** A back-up to review 2, restoring E1: its request alone, no result. */
const backUpPending = backUpOn(toAttempt(2), e1).slice(0, 1)

describe("no reason (ruling 2)", () => {
  it("gives none with no review after the change", () => {
    expect(reasonsAfter(settling)).toEqual(["awaiting, none"])
  })

  it("gives none to a settlement in force", () => {
    expect(reasonsAfter(covered)).toEqual(["in force, op-3"])
  })

  it("gives none when a back-up took the review off the line", () => {
    expect(reasonsAfter([...notKept, ...backUpOn(toAttempt(2), b)])).toEqual([
      "awaiting, none",
    ])
    expect(reasonsAfter([...covered, ...backUpOn(toAttempt(2), b)])).toEqual([
      "awaiting, none",
    ])
  })

  it("gives none when the log has no tree handed to the review", () => {
    // Review 4, with no tree, is later than review 3, which has a reason:
    // were review 4 not the one explained, review 3's reason would show.
    const untreed = [
      ...notKept,
      ...batchI(4, Roles.Reviewer, Option.none()),
      launched(4),
      finished(4, new ChangesRequested()),
      reported(4, Roles.Reviewer),
      filedRecorded(4, ["F1"]),
      keptAtEnd(4, d),
    ]
    expect(reasonsAfter(untreed)).toEqual(["awaiting, none"])
  })
})

describe("each reason on its own (ruling 2)", () => {
  it("is another tree after a change moves away from the review's", () => {
    expect(reasonsAfter([...covered, ...loggedChange(2, b, d)])).toEqual([
      "awaiting, ReviewGivenOtherTree op-3",
    ])
  })

  it("is no kept end, then an end that is not the tree handed", () => {
    expect(reasonsAfter(notKept)).toEqual(["awaiting, ReviewEndNotKept op-3"])
    expect(reasonsAfter(moved)).toEqual(["awaiting, ReviewEndMoved op-3"])
  })

  it("is the worktree with an edit running or interrupted", () => {
    const running = [...covered, ...correctionRunning(4, 3, b)]
    expect(reasonsAfter(running)).toEqual(["awaiting, WorktreeUntrusted op-3"])
    expect(reasonsAfter([...running, ...endedByTheOwner(4)])).toEqual([
      "awaiting, WorktreeUntrusted op-3",
    ])
  })

  it("is the worktree after a correction that ended unusable", () => {
    expect(
      reasonsAfter([...covered, ...correctionOn(4, 3, b, crashed)]),
    ).toEqual(["awaiting, WorktreeUntrusted op-3"])
  })

  it("is the worktree while a restore is pending", () => {
    expect(reasonsAfter([...covered, ...backUpPending])).toEqual([
      "awaiting, WorktreeUntrusted op-3",
    ])
  })
})

describe("the review explained (ruling 2)", () => {
  it("is the later of two usable reviews after the change", () => {
    const two = [...notKept, ...reviewEnding(4, 3, b, Option.some(d))]
    expect(reasonsAfter(two)).toEqual(["awaiting, ReviewEndMoved op-4"])
  })

  it("is never a later review that ended unusable", () => {
    const later = [...notKept, ...reviewOn(4, 3, b, crashed)]
    expect(reasonsAfter(later)).toEqual(["awaiting, ReviewEndNotKept op-3"])
  })

  it("is chosen by log order, its list at launch lacking the change", () => {
    const log = [
      ...raised,
      ...loggedChange(1, e1, a),
      ...settlingChange(2, a, b, 2),
      ...loggedChange(3, b, a),
      ...reviewOn(3, 2, a, new Success()),
    ]
    expect(reasonsAfter(log)).toEqual(["lapsed"])
    expect(reasonsAfter([...log, ...loggedChange(4, a, b)])).toEqual([
      "awaiting, ReviewGivenOtherTree op-3",
    ])
  })
})

describe("two reasons at once, the first given (ruling 2)", () => {
  it("gives another tree before no kept end", () => {
    expect(reasonsAfter([...notKept, ...loggedChange(2, b, d)])).toEqual([
      "awaiting, ReviewGivenOtherTree op-3",
    ])
  })

  it("gives a moved end before the worktree", () => {
    expect(reasonsAfter([...moved, ...correctionRunning(4, 3, b)])).toEqual([
      "awaiting, ReviewEndMoved op-3",
    ])
  })

  it("gives no kept end before the worktree", () => {
    expect(reasonsAfter([...notKept, ...correctionRunning(4, 3, b)])).toEqual([
      "awaiting, ReviewEndNotKept op-3",
    ])
  })

  it("gives another tree while the worktree is untrusted", () => {
    // Review 3 saw B; change 2 moved the tree to D, where a correction is
    // running or ended unusable (review my9kjgqb-l9h6k6 F5): the tree is
    // compared even while the worktree is untrusted.
    const onD = [...covered, ...loggedChange(2, b, d)]
    expect(reasonsAfter([...onD, ...correctionRunning(4, 3, d)])).toEqual([
      "awaiting, ReviewGivenOtherTree op-3",
    ])
    expect(reasonsAfter([...onD, ...correctionOn(4, 3, d, crashed)])).toEqual([
      "awaiting, ReviewGivenOtherTree op-3",
    ])
  })
})
