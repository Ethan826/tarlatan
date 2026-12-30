// A review's consent events in batch I: the snapshot taken, the re-review
// check and the handoff approval. Apart from review-prepared.ts so each
// stays short.
import { Array as Arr, Effect, Option } from "effect"
import { HandoffApproved, SnapshotTaken } from "../domain/events.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { OpId, Revision } from "../domain/ids.ts"
import { Roles } from "../domain/roles.ts"
import { Attestations } from "../domain/session.ts"
import type { OpenSession, SessionState } from "../domain/session-state.ts"
import { awaitsReReview, gateOwed } from "../features/session-phases.ts"
import { reviewCheckedOf } from "../features/session-changes.ts"
import type { PrepareInput } from "./launch-plan.ts"

/**
 * Batch I's consent events: the snapshot taken for the awaited attempt
 * `awaitedOpId`, the re-review check, and the handoff approval to the
 * reviewer, which after a passing review approves that review.
 */
export const consentEvents = (
  input: PrepareInput,
  awaitedOpId: OpId,
  tree: Revision,
) =>
  Effect.gen(function* () {
    const { sessionId } = input.session.opened
    return [
      new SnapshotTaken({ sessionId, forOpId: awaitedOpId, tree }),
      ...(yield* reReviewCheck(input.session, input.state, awaitedOpId, tree)),
      new HandoffApproved({
        sessionId,
        fromOpId: awaitedOpId,
        toRole: Roles.Reviewer,
        tree,
        findingsSha256: Option.none(),
        attests: Attestations.QuiescenceAndInspection,
      }),
    ]
  })

/**
 * Batch I's `ReviewChecked` when the review runs again after an
 * overrule, or a settlement that awaits a review (dogfood-56 ruling 1):
 * the reviewed tree against the fresh snapshot `tree`, with the
 * changes logged since the review when they differ (dogfood-25 owner
 * rulings 2 and 3), as `correct` and `close --finished` append it. None
 * after an edit, and none for the gate review owed after a passing review,
 * which is judged on the current tree (dogfood-23 owner ruling 6).
 */
const reReviewCheck = (
  session: OpenSession,
  state: SessionState,
  reviewOpId: OpId,
  tree: Revision,
) =>
  awaitsReReview(state) && !gateOwed(state)
    ? Effect.map(
        Effect.fromOption(session.reviewedTree),
        (reviewedTree): ReadonlyArray<ProjectEvent> => [
          reviewCheckedOf({
            sessionId: session.opened.sessionId,
            reviewOpId,
            reviewedTree,
            tree,
            postReviewChanges: session.postReviewChanges,
          }),
        ],
      )
    : Effect.succeed<ReadonlyArray<ProjectEvent>>(Arr.empty())
