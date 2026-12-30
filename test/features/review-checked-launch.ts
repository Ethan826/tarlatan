// The `ReviewChecked` Program writes in a launch's batch I (dogfood-25
// rulings 1 to 3; dogfood-56 ruling 1), for the generated histories of
// settle-elsewhere-history.ts and the hand-built logs of
// settlement-citation-logs.ts: a correction's, and a review's run again
// while a review that asked for changes awaits its correction, through
// Program's own `reviewCheckedOf` (src/features/session-changes.ts).
import { Option, Schema } from "effect"
import {
  FindingsRecorded,
  ReviewChecked,
  SnapshotTaken,
} from "../../src/domain/events.ts"
import type { Revision } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { AwaitingHandoff } from "../../src/domain/session-state.ts"
import { reviewCheckedOf } from "../../src/features/session-changes.ts"
import { foldSession } from "../../src/features/session.ts"
import { handedTreeIn } from "./settlement-history-trees.ts"

/**
 * `appended`, a launch after `before`, with the `ReviewChecked` Program
 * writes when a review awaits its handoff: a correction's replaced, and
 * one put after the `SnapshotTaken` of a review run again while a review
 * that asked for changes awaits its correction, of the awaited review's
 * tree and the work tree, with the changes logged since that review. A
 * review after a passing review, an implementation or a correction gets
 * none, as `reReviewCheck` (src/program/review-consent.ts) decides (review
 * my95ox2f-f12lh8 F2).
 */
export const withReviewChecked = (
  before: ReadonlyArray<ProjectEvent>,
  appended: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<ProjectEvent> => {
  const { state } = foldSession(before)
  if (!Schema.is(AwaitingHandoff)(state)) return appended
  const asked = before.some(
    (event) =>
      Schema.is(FindingsRecorded)(event) &&
      event.reviewOpId === state.opId &&
      event.findings.length > 0,
  )
  const checkedOn = (tree: Revision) =>
    Option.map(handedTreeIn(before, state.opId), (reviewedTree) =>
      reviewCheckedOf({
        sessionId: state.session.opened.sessionId,
        reviewOpId: state.opId,
        reviewedTree,
        tree,
        postReviewChanges: state.session.postReviewChanges,
      }),
    )
  return appended.flatMap((event): ReadonlyArray<ProjectEvent> => {
    if (Schema.is(ReviewChecked)(event))
      return Option.toArray(checkedOn(event.currentTree))
    if (
      asked &&
      Schema.is(SnapshotTaken)(event) &&
      event.forOpId === state.opId
    )
      return [event, ...Option.toArray(checkedOn(event.tree))]
    return [event]
  })
}
