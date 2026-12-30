// The states of a settlement through a session (dogfood-56, facts 5 to 7):
// awaiting until a usable review sees the tree, in force after it, kept
// as it was by an unusable review and while a review runs, never in force
// while a correction runs or after an unusable one; lapsed after a back-up
// to a point before the change, still held after a back-up to the parent
// of an attempt run after it, in force again after a back-up to the tree a
// covering review saw, and lapsed after a back-up to a tree with no list
// (a log from before 0.3.0, whose review was handed an edit nobody
// logged); lapsed after a change back to a tree from before the settling
// change, awaiting after one to a new tree, and in force again at once
// after one back to a tree a covering review saw. Counterexamples: settled
// with no review; an unusable review counted; a settlement lapsed because
// the session shows no current tree; a list from the back-up target's
// position alone; the current list used for a tree with no list; a review
// of D settling the finding on B; a return noticed only at a change's
// `from`. A review covers nothing when its own end tree was not kept or
// differs from the tree it was handed (coordinator ruling A), and a
// back-up to the tree the settling change itself ended on leaves the
// settlement awaiting, not lapsed (R3).
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { Success } from "../../src/domain/outcomes.ts"
import { loggedChange } from "./line-changes.ts"
import { backUpOn, toAttempt, toOpen } from "./line-requests.ts"
import {
  correctionOn,
  correctionRunning,
  crashed,
  implemented,
  reviewEnding,
  reviewOn,
  reviewRunning,
  settlingChange,
  statesAfter,
  trees,
} from "./settlement-cases.ts"

const { open, e1, a, b, d, x } = trees

/** Review 2 raised F1 on E1. */
const raised = [...implemented, ...reviewOn(2, 1, e1)]

/** Change 1 settles F1 on B. */
const settling = [...raised, ...settlingChange(1, e1, b, 2)]

/** Review 3 covers change 1 on B, asking for changes again. */
const covered = [...settling, ...reviewOn(3, 2, b)]

describe("a settlement's state, by reviews and corrections (fact 5)", () => {
  it("awaits a review until a usable one sees the tree", () => {
    expect(statesAfter(settling)).toEqual(["awaiting"])
    expect(statesAfter(covered)).toEqual(["in force, op-3"])
    expect(statesAfter([...settling, ...reviewOn(3, 2, b, crashed)])).toEqual([
      "awaiting",
    ])
  })

  it("keeps its state after an unusable review and while one runs", () => {
    expect(statesAfter([...covered, ...reviewOn(4, 3, b, crashed)])).toEqual([
      "in force, op-3",
    ])
    expect(statesAfter([...covered, ...reviewRunning(4, 3, b)])).toEqual([
      "in force, op-3",
    ])
    expect(statesAfter([...settling, ...reviewRunning(3, 2, b)])).toEqual([
      "awaiting",
    ])
  })

  it("is not in force during a correction, nor after an unusable one", () => {
    expect(statesAfter([...covered, ...correctionRunning(4, 3, b)])).toEqual([
      "awaiting",
    ])
    expect(
      statesAfter([...covered, ...correctionOn(4, 3, b, crashed)]),
    ).toEqual(["awaiting"])
  })
})

describe("a review's own end tree (coordinator ruling A)", () => {
  it("covers nothing when its end tree was not kept", () => {
    expect(
      statesAfter([...settling, ...reviewEnding(3, 2, b, Option.none())]),
    ).toEqual(["awaiting"])
  })

  it("covers nothing when its end tree differs, even once undone", () => {
    const moved = [...settling, ...reviewEnding(3, 2, b, Option.some(d))]
    expect(statesAfter(moved)).toEqual(["awaiting"])
    const undone = [
      ...moved,
      ...loggedChange(2, b, d),
      ...loggedChange(3, d, b),
    ]
    expect(statesAfter(undone)).toEqual(["awaiting"])
  })

  // Which of two covering reviews is cited is in
  // settlement-citations.test.ts, on logs the command rules allow (review
  // my943vyd-qvyyy3 F3).
})

describe("a settlement after a back-up (fact 6)", () => {
  it("lapses after a back-up to a point before the change", () => {
    expect(statesAfter([...covered, ...backUpOn(toAttempt(2), e1)])).toEqual([
      "lapsed",
    ])
  })

  it("is still held after a back-up to the parent of a later attempt", () => {
    const corrected = [...settling, ...correctionOn(3, 2, b)]
    expect(statesAfter([...corrected, ...backUpOn(toAttempt(2), b)])).toEqual([
      "awaiting",
    ])
  })

  it("is in force after a back-up to the tree a covering review saw", () => {
    const corrected = [...covered, ...correctionOn(4, 3, b)]
    expect(statesAfter(corrected)).toEqual(["awaiting"])
    expect(statesAfter([...corrected, ...backUpOn(toAttempt(3), b)])).toEqual([
      "in force, op-3",
    ])
  })

  it("lapses after a back-up to a tree with no list (before 0.3.0)", () => {
    const unlogged = [
      ...implemented,
      ...reviewOn(2, 1, x),
      ...settlingChange(1, e1, b, 2),
    ]
    expect(statesAfter(unlogged)).toEqual(["awaiting"])
    expect(statesAfter([...unlogged, ...backUpOn(toAttempt(2), x)])).toEqual([
      "lapsed",
    ])
  })
})

describe("a settlement after later changes (fact 7)", () => {
  /** Change 1 makes A; change 2 settles F1 from A to B; review 3 sees B. */
  const fromA = [
    ...raised,
    ...loggedChange(1, e1, a),
    ...settlingChange(2, a, b, 2),
    ...reviewOn(3, 2, b, new Success()),
  ]

  it("lapses when a change returns to the settling change's from", () => {
    expect(statesAfter(fromA)).toEqual(["in force, op-3"])
    expect(statesAfter([...fromA, ...loggedChange(3, b, a)])).toEqual([
      "lapsed",
    ])
  })

  it("lapses when a change returns to a tree that is no change's from", () => {
    expect(statesAfter([...fromA, ...loggedChange(3, b, open)])).toEqual([
      "lapsed",
    ])
  })

  it("awaits a review after a change makes a new tree", () => {
    const moved = [...fromA, ...loggedChange(3, b, d)]
    expect(statesAfter(moved)).toEqual(["awaiting"])
    expect(
      statesAfter([...moved, ...reviewOn(4, 3, d, new Success())]),
    ).toEqual(["in force, op-4"])
  })

  it("lapses when a correction returns to a tree before the change", () => {
    const backTo = [...covered, ...correctionOn(4, 3, b, new Success(), e1)]
    expect(statesAfter(backTo)).toEqual(["lapsed"])
    const ahead = [...covered, ...correctionOn(4, 3, b, new Success(), d)]
    expect(statesAfter(ahead)).toEqual(["awaiting"])
    expect(
      statesAfter([...ahead, ...reviewOn(5, 4, d, new Success())]),
    ).toEqual(["in force, op-5"])
  })

  it("awaits on A, B, D reviewed, then B again: D's review covers no B", () => {
    const log = [
      ...settling,
      ...loggedChange(2, b, d),
      ...reviewOn(3, 2, d, new Success()),
      ...loggedChange(3, d, b),
    ]
    expect(statesAfter(log)).toEqual(["awaiting"])
  })

  it("is in force again at once on a return to a tree a review saw", () => {
    const log = [...covered, ...loggedChange(2, b, d), ...loggedChange(3, d, b)]
    expect(statesAfter([...covered, ...loggedChange(2, b, d)])).toEqual([
      "awaiting",
    ])
    expect(statesAfter(log)).toEqual(["in force, op-3"])
  })

  it("awaits after a back-up to the tree the settling change made (R3)", () => {
    const log = [
      ...raised,
      ...settlingChange(1, e1, open, 2),
      ...backUpOn(toOpen, open),
    ]
    expect(statesAfter(log)).toEqual(["awaiting"])
  })

  it("awaits on the raised tree of an old log, a usable review there", () => {
    const log = [
      ...implemented,
      ...reviewOn(2, 1, x),
      ...settlingChange(1, e1, b, 2),
      ...loggedChange(2, b, x),
      ...reviewOn(3, 2, x, new Success()),
    ]
    expect(statesAfter(log)).toEqual(["awaiting"])
  })
})
