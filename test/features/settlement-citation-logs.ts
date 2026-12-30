// Logs with two covering reviews (dogfood-56 ruling 9, coordinator ruling
// A; review my943vyd-qvyyy3 F3), appended as `review` with no flags
// appends them: each review is the one the schedule names, with its scope
// recorded right after its intent. Review 2 asks for changes with F1 on
// E1, change 1 settles F1 from E1 to B, review 3 is the between review that
// the settlement allows and passes on B, and review 4 is the gate review it
// leaves owed. Review 3 runs again while review 2 awaits its correction, so
// its batch I has the `ReviewChecked` Program writes there (review
// my95ox2f-f12lh8 F2). settlement-citations.test.ts checks that the rules
// allow each review; settlement-fixed.ts and settlement-fixed-pending.ts
// add the logs to fact 8, and build other histories with `scheduledReview`.
import { expect } from "@effect/vitest"
import { Option, Schema } from "effect"
import { ReviewScoped, SnapshotTaken } from "../../src/domain/events.ts"
import type { Revision } from "../../src/domain/ids.ts"
import {
  ChangesRequested,
  type StepOutcome,
  Success,
} from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { Roles } from "../../src/domain/roles.ts"
import { scheduledReviewOf } from "../../src/features/review-schedule.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { reviewIntent } from "./gate-fixtures.ts"
import { brief, keptAtEnd } from "./line-kept-trees.ts"
import { keptAtStart } from "./line-requests.ts"
import { withReviewChecked } from "./review-checked-launch.ts"
import {
  approved,
  finished,
  launched,
  opId,
  reported,
  sessionId,
} from "./session-fixtures.ts"
import {
  filedRecorded,
  implemented,
  settlingChange,
  trees,
} from "./settlement-cases.ts"

const { e1, b } = trees

/**
 * `before`, then review n of attempt `from`, handed `tree`, as `review`
 * appends it with no flags: the scheduled client and scope, the scope's
 * since tree the last reviewed one, and when it runs again while a review
 * that asked for changes awaits its correction, the `ReviewChecked`
 * Program puts after `SnapshotTaken` (review my95ox2f-f12lh8 F2). It ends
 * with `outcome`, recording F1 for a request for changes, and its end is
 * kept on `tree` when `kept`.
 */
export const scheduledReview = (
  before: ReadonlyArray<ProjectEvent>,
  n: number,
  from: number,
  tree: Revision,
  outcome: StepOutcome,
  kept: boolean,
): ReadonlyArray<ProjectEvent> => {
  const state = foldSession(before).state
  const choice = Option.getOrElse(scheduledReviewOf(state), () =>
    expect.unreachable("the schedule names no review"),
  )
  const since = Option.flatMap(openSessionOf(state), (open) =>
    Option.map(open.lastReview, (last) => last.tree),
  )
  const handedOver = withReviewChecked(before, [
    new SnapshotTaken({ sessionId, forOpId: opId(from), tree }),
  ])
  return [
    ...before,
    ...handedOver,
    approved(from, Roles.Reviewer, tree),
    reviewIntent(n, choice),
    new ReviewScoped({
      sessionId,
      opId: opId(n),
      scope: choice.scope,
      sinceTree:
        choice.scope === ReviewScopes.SinceLast ? since : Option.none(),
    }),
    brief(n),
    keptAtStart(n, tree),
    launched(n),
    finished(n, outcome),
    reported(n, Roles.Reviewer),
    filedRecorded(n, Schema.is(Success)(outcome) ? [] : ["F1"]),
    ...(kept ? [keptAtEnd(n, tree)] : []),
  ]
}

/** Review 2 raised F1 on E1, and change 1 settles it from E1 to B. */
export const settled = [
  ...scheduledReview(implemented, 2, 1, e1, new ChangesRequested(), true),
  ...settlingChange(1, e1, b, 2),
]

/**
 * The between review 3 and the gate review 4 after review 2 and change 1,
 * both passing on B, with their ends kept as `keptThird` and `keptFourth`
 * say.
 */
export const twoReviews = (
  keptThird: boolean,
  keptFourth: boolean,
): ReadonlyArray<ProjectEvent> =>
  scheduledReview(
    scheduledReview(settled, 3, 2, b, new Success(), keptThird),
    4,
    3,
    b,
    new Success(),
    keptFourth,
  )
