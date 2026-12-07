// Batch I's events around a review's intent (dogfood-23 owner rulings 5 and
// 17): a departure's `ClientChosen`, first, before `SnapshotTaken`, so
// nothing comes between `HandoffApproved` and `Intended`; and every
// review's `ReviewScoped`, right after `Intended`. Apart from
// review-prepared.ts so each module stays short.
import { Option } from "effect"
import { ClientChosen, ReviewScoped } from "../domain/events.ts"
import type { OpId, Revision } from "../domain/ids.ts"
import { ReviewScopes } from "../domain/review-scope.ts"
import type { Review } from "../domain/session.ts"
import type { OpenSession } from "../domain/session-state.ts"
import {
  departs,
  recordedChoice,
  type ReviewChoices,
} from "../features/command-rules-gate.ts"
import type { IntentEvents } from "./launch-plan.ts"

/** What the intent's events are read from: the command and its choices. */
export interface ReviewIntent {
  readonly command: Review
  readonly choice: ReviewChoices
}

/**
 * Batch I's events around the review's intent: the departure first when the
 * flags depart from the schedule (with the owner's reason), and the scope,
 * with the last reviewed tree for `since-last`, right after `Intended`.
 */
export const intentEventsOf =
  (session: OpenSession, launch: ReviewIntent) =>
  (opId: OpId): IntentEvents => {
    const { sessionId } = session.opened
    const { scheduled, chosen } = launch.choice
    const reason = departs(chosen, scheduled)
      ? launch.command.reason
      : Option.none<string>()
    const departure = (text: string) =>
      new ClientChosen({
        sessionId,
        opId,
        scheduled: recordedChoice(scheduled),
        chosen: recordedChoice(chosen),
        reason: text,
      })
    const sinceTree =
      chosen.scope === ReviewScopes.SinceLast
        ? Option.map(session.lastReview, (last) => last.tree)
        : Option.none<Revision>()
    return {
      first: Option.toArray(Option.map(reason, departure)),
      afterIntent: [
        new ReviewScoped({ sessionId, opId, scope: chosen.scope, sinceTree }),
      ],
    }
  }
