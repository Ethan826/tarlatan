// The review the schedule names for a launch (client selection design,
// "Launch" and "When `review` may run"; dogfood-24 owner rulings 6 and
// 13): the open session's `nextReview`, or, where it owes none and the
// review runs as the re-review after an overrule, the gate client on the
// whole tree. A settlement alone lets `review` run again only after a
// review that asked for changes and does not pass, where `nextReview`
// owes a review (dogfood-56 ruling 1; dogfood-57 ruling 3). The departure
// rules, `ClientChosen.scheduled`, `next` and the launch all take it from
// here, read from the same fold.
import { Match, Option } from "effect"
import { type ClientChoice } from "../domain/client-events.ts"
import {
  type ClientPolicy,
  legacySessionPolicy,
} from "../domain/client-policy.ts"
import type { Client } from "../domain/clients.ts"
import { type ReviewScope, ReviewScopes } from "../domain/review-scope.ts"
import type { Review } from "../domain/session.ts"
import type { SessionState } from "../domain/session-state.ts"
import { awaitsReReview, openSessionOf } from "./session-phases.ts"

/** A review's client and scope, both named. */
export interface ReviewChoice {
  readonly client: Client
  readonly scope: ReviewScope
}

/** The review the schedule names and the review the flags choose. */
export interface ReviewChoices {
  readonly scheduled: ReviewChoice
  readonly chosen: ReviewChoice
}

/**
 * The policy of the open session in `state` (dogfood-24 owner ruling 5):
 * its recorded one, or the legacy map with Claude editing for a session
 * with no `PolicyRecorded`; the latter too with no session open.
 */
export const policyOf = (state: SessionState): ClientPolicy =>
  Option.match(openSessionOf(state), {
    onNone: () => legacySessionPolicy,
    onSome: (session) => session.policy,
  })

/** The gate review under `policy`: its gate client, whole. */
export const gateReviewOf = (policy: ClientPolicy): ReviewChoice => ({
  client: policy.review.gate,
  scope: ReviewScopes.Whole,
})

/**
 * The review the schedule names in `state`, when it names one (dogfood-24
 * owner rulings 6 and 14): the open session's `ReviewDue`; with
 * `NoReviewOwed`, the gate client on the whole tree while the review would
 * run as the re-review after an overrule (`awaitsReReview`; design, "When
 * `review` may run"), which a settlement alone never makes it (dogfood-56
 * ruling 1; dogfood-57 ruling 3); none otherwise, and none with no session
 * open.
 */
export const scheduledReviewOf = (
  state: SessionState,
): Option.Option<ReviewChoice> =>
  Option.flatMap(openSessionOf(state), (session) =>
    Match.valueTags(session.nextReview, {
      ReviewDue: (due) => Option.some({ client: due.client, scope: due.scope }),
      NoReviewOwed: () =>
        awaitsReReview(state)
          ? Option.some(gateReviewOf(session.policy))
          : Option.none(),
    }),
  )

/**
 * The review a departure is judged against in `state`:
 * {@link scheduledReviewOf}, else the gate review of the session's policy,
 * where `review` is refused for its state anyway.
 */
export const scheduledReview = (state: SessionState): ReviewChoice =>
  Option.getOrElse(scheduledReviewOf(state), () =>
    gateReviewOf(policyOf(state)),
  )

/**
 * `review`'s schedule in `state` and the review its flags choose: what the
 * rules judge and Program launches, from one fold (dogfood-24 owner ruling
 * 13).
 */
export const reviewChoiceOf = (
  review: Review,
  state: SessionState,
): ReviewChoices => {
  const scheduled = scheduledReview(state)
  return { scheduled, chosen: chosenReview(review, scheduled) }
}

/**
 * The review `review`'s flags choose: each flag given, else the
 * schedule's, so a departure in one inherits the schedule's other half.
 */
export const chosenReview = (
  review: Review,
  scheduled: ReviewChoice,
): ReviewChoice => ({
  client: Option.getOrElse(review.client, () => scheduled.client),
  scope: Option.getOrElse(review.scope, () => scheduled.scope),
})

/** Whether `chosen` departs from `scheduled` in its client or its scope. */
export const departs = (
  chosen: ReviewChoice,
  scheduled: ReviewChoice,
): boolean =>
  chosen.client !== scheduled.client || chosen.scope !== scheduled.scope

/** A review's choice as the log records it, its scope present. */
export const recordedChoice = (choice: ReviewChoice): ClientChoice => ({
  client: choice.client,
  scope: Option.some(choice.scope),
})
