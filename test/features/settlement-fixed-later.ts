// The fixed histories of fact 7 that start from a change to A (dogfood-56;
// review my7pzfyl-g3mm42 F2): review 2 raised F1 on E1, change 1 makes A,
// change 2 settles F1 from A to B, and the between review 3 sees B and
// passes, as `review` with no flags appends it; then later changes return
// to A, to the open tree or go to a new tree D, which the gate review the
// schedule leaves owed sees. The first ends where the settlement first
// awaits a review, so that fact 10 has a hand-worked list there (review
// my95ox2f-f12lh8 F1). Built as settlement-fixed.ts builds its histories;
// change k is op-c<k>.
import { Success } from "../../src/domain/outcomes.ts"
import { changeOpId, loggedChange } from "./line-changes.ts"
import { raised, settlingChange, trees } from "./settlement-cases.ts"
import { scheduledReview } from "./settlement-citation-logs.ts"
import type { FixedHistory } from "./settlement-fixed.ts"

const { open, e1, a, b, d } = trees

/** Changes `ks` as a list. */
const listOf = (...ks: ReadonlyArray<number>) => ks.map(changeOpId)

/** Change 1 makes A; change 2 settles F1 from A to B. */
const settledFromA = [
  ...raised,
  ...loggedChange(1, e1, a),
  ...settlingChange(2, a, b, 2),
]

/** Then review 3, the between review, sees B and passes. */
const fromA = scheduledReview(settledFromA, 3, 2, b, new Success(), true)

/** Then change 3 makes D. */
const toD = [...fromA, ...loggedChange(3, b, d)]

/** The histories of this module (see the module comment). */
export const laterHistories: ReadonlyArray<FixedHistory> = [
  {
    name: "a settling change after a change",
    events: settledFromA,
    list: listOf(1, 2),
    current: b,
  },
  {
    name: "a later change after a review",
    events: fromA,
    list: listOf(1, 2),
    current: b,
  },
  {
    name: "a return to the settling change's from",
    events: [...fromA, ...loggedChange(3, b, a)],
    list: listOf(1, 3),
    current: a,
  },
  {
    name: "a return to a tree no change left",
    events: [...fromA, ...loggedChange(3, b, open)],
    list: listOf(3),
    current: open,
  },
  {
    name: "a change to a new tree",
    events: toD,
    list: listOf(1, 2, 3),
    current: d,
  },
  {
    name: "a change to a new tree, reviewed",
    events: scheduledReview(toD, 4, 3, d, new Success(), true),
    list: listOf(1, 2, 3),
    current: d,
  },
]
