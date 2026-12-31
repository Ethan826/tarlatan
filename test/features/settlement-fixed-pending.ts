// Three fixed histories of fact 8 (dogfood-56; coordinator ruling R10,
// review my7rpj8a-frgroz F1 and F2, review my943vyd-qvyyy3 F3), each with
// its settlements' states at the end, so that a test fails when `covers`
// (src/features/settlement-states.ts) or `worktreeTrusted`
// (src/features/settlement-trees.ts) drops a condition, or the citation
// changes. In the first, a review was handed the current tree but launched
// before the settling change was in the list: without the launch condition
// it would put the settlement in force. In the second, a covering review
// saw the tree, and a back-up was requested and has not completed: without
// the held-restore condition the settlement would be in force. In the
// third, two reviews cover the change, and the first is cited. Built as
// settlement-fixed.ts builds its histories; change k is op-c<k>.
import { Success } from "../../src/domain/outcomes.ts"
import { changeOpId, loggedChange } from "./line-changes.ts"
import { backUpOn, toAttempt } from "./line-requests.ts"
import {
  correctionOn,
  raised,
  reviewOn,
  settling,
  settlingChange,
  trees,
} from "./settlement-cases.ts"
import { twoReviews } from "./settlement-citation-logs.ts"
import type { FixedHistory } from "./settlement-fixed.ts"

const { e1, a, b } = trees

/** A back-up to review 2, restoring E1: its request alone, no result. */
const backUpPending = backUpOn(toAttempt(2), e1).slice(0, 1)

/**
 * R10 point 1: review 2 of E1 raises F1, correction 3 ends on B, review 4
 * is handed B and passes, change 2 goes from B to A, and change 3 from A
 * back to B settles F1. B's last list was empty when review 4 was
 * launched, so no review covers change 3.
 */
const launchedBefore: FixedHistory = {
  name: "a review of the tree, launched before the settling change",
  events: [
    ...raised,
    ...correctionOn(3, 2, e1, new Success(), b),
    ...reviewOn(4, 3, b, new Success()),
    ...loggedChange(2, b, a),
    ...settlingChange(3, a, b, 2),
  ],
  list: [changeOpId(3)],
  current: b,
  states: ["awaiting"],
}

/**
 * R10 point 2: change 1 settles F1 on B, review 3 covers it, and a
 * back-up to review 2 is requested and has not completed, so the
 * session is held and the worktree may differ from B.
 */
const restorePending: FixedHistory = {
  name: "a covering review, then a back-up still pending",
  events: [...settling, ...reviewOn(3, 2, b), ...backUpPending],
  list: [changeOpId(1)],
  current: b,
  states: ["awaiting"],
}

/**
 * Two covering reviews, both qualifying (review my943vyd-qvyyy3 F3): a
 * between review that the settlement allowed passes on B, then the gate
 * review it left owed passes on B. The first is cited.
 */
const twoCovering: FixedHistory = {
  name: "two covering reviews, the first cited",
  events: twoReviews(true, true),
  list: [changeOpId(1)],
  current: b,
  states: ["in force, op-3"],
}

/** The histories of this module, in the order above. */
export const pendingHistories: ReadonlyArray<FixedHistory> = [
  launchedBefore,
  restorePending,
  twoCovering,
]
