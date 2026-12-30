// The fixed histories of facts 8 and 10 (dogfood-56; review my7pzfyl-g3mm42
// F2): every case of facts 6 and 7, with ruling A's, R3's and R10's
// (settlement-fixed-pending.ts, with states), as the commands append them
// (settlement-cases.ts), each with the change list and current tree that
// ruling 8 gives after its last event, worked out by hand from the trees.
// The commands can write each of them (review my95ox2f-f12lh8 F2): a
// review after a passing one is the gate review the schedule leaves owed,
// built as `review` with no flags appends it (settlement-citation-logs.ts),
// and the citation cases are those logs. Those that start from a change to
// A are in settlement-fixed-later.ts. The histories from before 0.3.0
// are the exception (settlement-fixed-old.ts). Some end where a settlement
// of the awaited review's finding first awaits a review, so that fact 10
// has a hand-worked list there (settlement-rules-property.test.ts). Every
// settlement is one ruling 7 accepts: its finding names src/fixed.ts and
// its change changes that file. Change k is op-c<k>.
import { Option } from "effect"
import type { OpId, Revision } from "../../src/domain/ids.ts"
import { Success } from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { changeOpId, loggedChange } from "./line-changes.ts"
import { backUpOn, endTree, toAttempt, toOpen } from "./line-requests.ts"
import {
  correctionOn,
  correctionRunning,
  crashed,
  raised,
  reviewEnding,
  reviewOn,
  reviewRunning,
  settling,
  settlingChange,
  trees,
} from "./settlement-cases.ts"
import {
  scheduledReview,
  settled,
  twoReviews,
} from "./settlement-citation-logs.ts"
import { laterHistories } from "./settlement-fixed-later.ts"
import { oldLogHistories } from "./settlement-fixed-old.ts"
import { pendingHistories } from "./settlement-fixed-pending.ts"

const { open, e1, b, d } = trees

/** A fixed history: its name, its log, its last list and current tree. */
export interface FixedHistory {
  readonly name: string
  readonly events: ReadonlyArray<ProjectEvent>
  readonly list: ReadonlyArray<OpId>
  readonly current: Revision
  /** Each settlement's state at the end, as `statesAfter` gives it. */
  readonly states?: ReadonlyArray<string>
}

/** Changes `ks` as a list. */
const listOf = (...ks: ReadonlyArray<number>) => ks.map(changeOpId)

/** Review 3 covers change 1 on B, asking for changes again. */
const covered = [...settling, ...reviewOn(3, 2, b)]

/** Review 3, the between review, covers change 1 on B and passes. */
const coveredPassed = scheduledReview(settling, 3, 2, b, new Success(), true)

/** Change 1 settles F1 from E1 back to the open tree. */
const settledToOpen = [...raised, ...settlingChange(1, e1, open, 2)]

/** Change 1 settles F1 on B; change 2 makes D. */
const settledThenD = [...settling, ...loggedChange(2, b, d)]

/** A review of B whose end moved to D (coordinator ruling A). */
const moved = [...settling, ...reviewEnding(3, 2, b, Option.some(d))]

/** A correction of review 3 after the settlement, ending on E4. */
const correctedCovered = [...covered, ...correctionOn(4, 3, b)]

/** A history, named. */
const fixed = (
  name: string,
  events: ReadonlyArray<ProjectEvent>,
  list: ReadonlyArray<OpId>,
  current: Revision,
): FixedHistory => ({ name, events, list, current })

/**
 * Every fixed history (see the module comment): fact 5's, coordinator
 * ruling A's, then fact 6's back-ups and fact 7's later edits.
 */
export const fixedHistories: ReadonlyArray<FixedHistory> = [
  fixed("awaiting", settling, listOf(1), b),
  fixed("awaiting, after a scheduled review", settled, listOf(1), b),
  fixed("covered", covered, listOf(1), b),
  fixed(
    "an unusable review",
    [...coveredPassed, ...reviewOn(4, 3, b, crashed)],
    listOf(1),
    b,
  ),
  fixed(
    "a review running",
    [...coveredPassed, ...reviewRunning(4, 3, b)],
    listOf(1),
    b,
  ),
  fixed(
    "a correction running",
    [...covered, ...correctionRunning(4, 3, b)],
    listOf(1),
    b,
  ),
  fixed(
    "an unusable correction",
    [...covered, ...correctionOn(4, 3, b, crashed)],
    listOf(1),
    b,
  ),
  fixed(
    "a review's end not kept",
    [...settling, ...reviewEnding(3, 2, b, Option.none())],
    listOf(1),
    b,
  ),
  fixed("a review's end moved", moved, listOf(1), b),
  fixed(
    "a review's end moved, undone by hand",
    [...moved, ...loggedChange(2, b, d), ...loggedChange(3, d, b)],
    listOf(1, 3),
    b,
  ),
  {
    name: "only the first review qualifies",
    events: twoReviews(true, false),
    list: listOf(1),
    current: b,
    states: ["in force, op-3"],
  },
  {
    name: "only the second review qualifies",
    events: twoReviews(false, true),
    list: listOf(1),
    current: b,
    states: ["in force, op-4"],
  },
  fixed(
    "a back-up before the change",
    [...covered, ...backUpOn(toAttempt(2), e1)],
    [],
    e1,
  ),
  fixed(
    "a back-up to the parent of a later attempt",
    [...settling, ...correctionOn(3, 2, b), ...backUpOn(toAttempt(2), b)],
    listOf(1),
    b,
  ),
  fixed(
    "a correction after a covering review",
    correctedCovered,
    listOf(1),
    endTree(4),
  ),
  fixed(
    "a back-up to the tree a covering review saw",
    [...correctedCovered, ...backUpOn(toAttempt(3), b)],
    listOf(1),
    b,
  ),
  fixed(
    "a settling change back to the open tree",
    settledToOpen,
    listOf(1),
    open,
  ),
  fixed(
    "a back-up to the tree the settling change made",
    [...settledToOpen, ...backUpOn(toOpen, open)],
    listOf(1),
    open,
  ),
  ...laterHistories,
  fixed(
    "a correction back before the change",
    [...covered, ...correctionOn(4, 3, b, new Success(), e1)],
    [],
    e1,
  ),
  fixed(
    "a correction to a new tree, reviewed",
    [
      ...covered,
      ...correctionOn(4, 3, b, new Success(), d),
      ...reviewOn(5, 4, d, new Success()),
    ],
    listOf(1),
    d,
  ),
  fixed("a change after the settling change", settledThenD, listOf(1, 2), d),
  fixed(
    "B, D reviewed, then B again",
    [
      ...settledThenD,
      ...reviewOn(3, 2, d, new Success()),
      ...loggedChange(3, d, b),
    ],
    listOf(1, 3),
    b,
  ),
  fixed(
    "a return to a tree a covering review saw",
    [...covered, ...loggedChange(2, b, d), ...loggedChange(3, d, b)],
    listOf(1, 3),
    b,
  ),
  ...oldLogHistories,
  ...pendingHistories,
]
