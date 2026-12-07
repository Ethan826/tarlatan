// The next-review rule (client selection design, "The next-review rule";
// dogfood-24 owner rulings 5 and 13): what the schedule owes next, from the
// session's policy, its attempts and the standing gate, read from the
// current line so a review a back-up passed over or a retry withdrew never
// counts. Pure and total.
import { Array as Arr, Option } from "effect"
import type { ReviewSchedule } from "../domain/client-policy.ts"
import {
  type NextReview,
  NoReviewOwed,
  ReviewDue,
} from "../domain/next-review.ts"
import type { Client } from "../domain/clients.ts"
import { type ReviewScope, ReviewScopes } from "../domain/review-scope.ts"
import { Roles } from "../domain/roles.ts"
import type { OpenSession, SessionAttempt } from "../domain/session-state.ts"
import { reviewPasses } from "./session-phases.ts"
import type { SessionLine } from "./session-line-model.ts"
import { isUsableCorrection, lineAttempts } from "./standing-gate.ts"
import { usable } from "./step-outcome.ts"

/**
 * What the schedule owes next under `policy` (design, "The next-review
 * rule"). Let *last* be the last usable review on the current line of
 * `line`. (1) None: `first`, whole. (2) A usable correction follows it:
 * `between`, `betweenScope`, whether *last* asked for changes or passed
 * with every finding overruled. (3) It passes and a gate review stands
 * (`session.standingGate`, which the fold judged with the same policy):
 * {@link domain/next-review!NoReviewOwed}. (4) It passes and none stands:
 * `gate`, whole, the gate owed. (5) It does not pass and no correction
 * follows it: `between`, `betweenScope`. "Passes" is
 * {@link features/session-phases!reviewPasses}. An unusable review is
 * never *last*, so the step it was meant to be is still owed.
 */
export const nextReview = (
  policy: ReviewSchedule,
  session: OpenSession,
  line: SessionLine,
): NextReview => {
  const attempts = lineAttempts(session, line)
  return Option.match(Arr.findLastIndex(attempts, isUsableReview), {
    onNone: () => reviewDue(policy.first, ReviewScopes.Whole, false),
    onSome: (index) => afterLast(policy, session, Arr.drop(attempts, index)),
  })
}

/** A review owed by `client` on `scope`. */
const reviewDue = (
  client: Client,
  scope: ReviewScope,
  gateOwed: boolean,
): NextReview => new ReviewDue({ client, scope, gateOwed })

/** Rules 2 to 5, from *last* and the attempts after it, *last* first. */
const afterLast = (
  policy: ReviewSchedule,
  session: OpenSession,
  fromLast: ReadonlyArray<SessionAttempt>,
): NextReview =>
  Arr.some(Arr.drop(fromLast, 1), isUsableCorrection)
    ? between(policy)
    : Option.exists(Arr.head(fromLast), (last) => reviewPasses(session, last))
      ? passed(policy, session)
      : between(policy)

/** Rules 2 and 5: the between review on the between scope. */
const between = (policy: ReviewSchedule): NextReview =>
  reviewDue(policy.between, policy.betweenScope, false)

/** Rules 3 and 4: no review while a gate stands, else the gate, owed. */
const passed = (policy: ReviewSchedule, session: OpenSession): NextReview =>
  Option.isSome(session.standingGate)
    ? new NoReviewOwed()
    : reviewDue(policy.gate, ReviewScopes.Whole, true)

/** Whether an attempt is a review that finished usable. */
const isUsableReview = (attempt: SessionAttempt): boolean =>
  attempt.intent.step.role === Roles.Reviewer &&
  Option.exists(attempt.finished, (finish) =>
    usable(Roles.Reviewer, finish.outcome),
  )
