// Which covering review a settlement in force cites (dogfood-56 ruling 9,
// coordinator ruling A; review my943vyd-qvyyy3 F3), on logs the commands
// can write (settlement-citation-logs.ts): a between review that the
// settlement allows passes, then the gate review it leaves owed. Before
// each review, `review` with no flags is allowed, and the review is the
// one the schedule names. A review whose end tree was not kept covers
// nothing. When only the first qualifies, or only the second, that one is
// cited; when both do, the first. The between review, run again while
// review 2 awaits its correction, has the `ReviewChecked` Program puts
// after its snapshot, the gate review none (review my95ox2f-f12lh8 F2).
// Counterexamples: the last covering review cited; a citation case the
// command rules refuse; a between review without its `ReviewChecked`.
import { describe, expect, it } from "@effect/vitest"
import { Option, Schema } from "effect"
import {
  Intended,
  ReviewChecked,
  ReviewScoped,
  SnapshotTaken,
} from "../../src/domain/events.ts"
import type { Revision } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Review } from "../../src/domain/session.ts"
import { SnapshotObserved } from "../../src/features/command-checks.ts"
import { Allowed, allowed } from "../../src/features/command-rules.ts"
import { scheduledReviewOf } from "../../src/features/review-schedule.ts"
import { foldSession } from "../../src/features/session.ts"
import { good } from "./command-fixtures.ts"
import { changeOpId } from "./line-changes.ts"
import { opId, sessionId } from "./session-fixtures.ts"
import { statesAfter, trees } from "./settlement-cases.ts"
import { twoReviews } from "./settlement-citation-logs.ts"
import { refusedSettlements } from "./settlement-history-paths.ts"

const { e1, b } = trees

/** Whether `review` with no flags may run after `before` on `tree`. */
const reviewAllowed = (before: ReadonlyArray<ProjectEvent>, tree: Revision) =>
  Schema.is(Allowed)(
    allowed(new Review({}), foldSession(before).state, {
      ...good,
      snapshot: new SnapshotObserved({
        check: { tree, passedRawChecks: true, driftPaths: [] },
      }),
    }),
  )

/**
 * Each review of `events` as the rules judged it before its batch I: the
 * client and scope it was launched with against the schedule's, and
 * whether `review` was allowed on its tree.
 */
const judgedReviews = (events: ReadonlyArray<ProjectEvent>) =>
  events.flatMap((event, index) => {
    if (!Schema.is(SnapshotTaken)(event)) return []
    const before = events.slice(0, index)
    const intent = events.slice(index).find(Schema.is(Intended))
    const scoped = events.slice(index).find(Schema.is(ReviewScoped))
    return [
      {
        allowed: reviewAllowed(before, event.tree),
        launched: { client: intent?.client, scope: scoped?.scope },
        scheduled: Option.getOrUndefined(
          scheduledReviewOf(foldSession(before).state),
        ),
      },
    ]
  })

/** The judgement of every review of a log the commands can write. */
const writable = (events: ReadonlyArray<ProjectEvent>) =>
  judgedReviews(events).map((judged) => ({
    allowed: true,
    launched: judged.scheduled,
    scheduled: judged.scheduled,
  }))

describe("the review a settlement in force cites (ruling 9, ruling A)", () => {
  it.each([
    [true, true],
    [true, false],
    [false, true],
    [false, false],
  ])("is a log the commands can write (kept: %s, %s)", (third, fourth) => {
    const log = twoReviews(third, fourth)
    const judged = judgedReviews(log)
    expect(judged).toEqual(writable(log))
    expect(judged).toHaveLength(3)
    expect(judged[1]?.launched.client).not.toEqual(judged[2]?.launched.client)
    expect(refusedSettlements(log)).toEqual([])
  })

  it("puts Program's ReviewChecked after the between review's snapshot", () => {
    const log = twoReviews(true, true)
    const checked = log.flatMap((event, index) =>
      Schema.is(ReviewChecked)(event) ? [{ event, index }] : [],
    )
    expect(checked).toHaveLength(1)
    const [only] = checked
    const snapshot = log[(only?.index ?? 0) - 1]
    expect(Schema.is(SnapshotTaken)(snapshot) && snapshot.tree).toBe(b)
    expect(only?.event).toEqual(
      new ReviewChecked({
        sessionId,
        reviewOpId: opId(2),
        reviewedTree: e1,
        currentTree: b,
        changes: Option.some([changeOpId(1)]),
      }),
    )
  })

  it("cites the first review when only the first qualifies", () => {
    expect(statesAfter(twoReviews(true, false))).toEqual(["in force, op-3"])
  })

  it("cites the second review when only the second qualifies", () => {
    expect(statesAfter(twoReviews(false, true))).toEqual(["in force, op-4"])
  })

  it("cites the first review when both qualify", () => {
    expect(statesAfter(twoReviews(true, true))).toEqual(["in force, op-3"])
  })

  it("leaves the settlement awaiting when neither qualifies", () => {
    expect(statesAfter(twoReviews(false, false))).toEqual(["awaiting"])
  })
})
