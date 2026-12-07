// The rules of the schedule and the gate (client selection design,
// "Launch", "When `review` may run" and "The gate at close"; dogfood-23
// owner rulings 4, 6, 7, 20 and 21): `review`'s state with the gate owed or
// standing, its departure from the schedule, and `close --finished`'s gate.
// Each reads the log and the command's flags alone, so Program judges them
// before any observation and stages nothing on a refusal.
import { Option, Schema } from "effect"
import { ChangeNote } from "../domain/change-events.ts"
import { type ClientChoice } from "../domain/client-events.ts"
import { legacyPolicy, type ReviewSchedule } from "../domain/client-policy.ts"
import type { Client } from "../domain/clients.ts"
import { type ReviewScope, ReviewScopes } from "../domain/review-scope.ts"
import {
  CloseKinds,
  type Review,
  type SessionClose,
} from "../domain/session.ts"
import type { SessionState } from "../domain/session-state.ts"
import { type Refusal, WrongState } from "./command-refusals.ts"
import {
  DepartureNeedsReason,
  GateReviewOwed,
  NoDeparture,
  NoGateOwed,
  NoReviewedTree,
  NoReviewOwed,
  noReviewOwedNext,
} from "./command-refusals-gate.ts"
import type { Rule } from "./command-checks.ts"
import {
  awaitsClose,
  gateOwed,
  openSessionOf,
  reviewable,
} from "./session-phases.ts"

/** A review's client and scope, both named. */
export interface ReviewChoice {
  readonly client: Client
  readonly scope: ReviewScope
}

/**
 * The review the schedule names under `policy`. Under the legacy plain map,
 * the only policy until slice 2, every rule of the design's next-review rule
 * names the same client on the whole tree (dogfood-23 owner ruling 4), so
 * this is the gate client, whole; slice 2's `nextReview` replaces it.
 */
export const scheduledReview = (policy: ReviewSchedule): ReviewChoice => ({
  client: policy.gate,
  scope: ReviewScopes.Whole,
})

/** The review the schedule names and the review the flags choose. */
export interface ReviewChoices {
  readonly scheduled: ReviewChoice
  readonly chosen: ReviewChoice
}

/**
 * `review`'s schedule under the legacy plain map and the review its flags
 * choose: what the rules judge and Program launches, from one place.
 */
export const reviewChoiceOf = (review: Review): ReviewChoices => {
  const scheduled = scheduledReview(legacyPolicy)
  return { scheduled, chosen: chosenReview(review, scheduled) }
}

/** The review `review`'s flags choose: each flag given, else the schedule's. */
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

/**
 * Why `review`'s flags are refused in `state` (dogfood-23 owner rulings 4
 * and 21): a departure from the legacy schedule with no reason, or with a
 * reason that is not a `ChangeNote` (`DepartureNeedsReason`), a reason with
 * no departure (`NoDeparture`), and
 * `since-last` with no usable review on the current line
 * (`NoReviewedTree`); none when the flags hold. With no session open only
 * the state rule refuses for the session.
 */
export const departureRefusals = (
  review: Review,
  state: SessionState,
): ReadonlyArray<Refusal> => {
  const { scheduled, chosen } = reviewChoiceOf(review)
  return [
    ...reasonRefusals(review, chosen, scheduled),
    ...baseRefusals(chosen, state),
  ]
}

/** {@link departureRefusals} as one rule of `review`. */
export const departure =
  (review: Review): Rule =>
  (state) =>
    departureRefusals(review, state)

/** The one `NoReviewOwed`, naming close. */
const noReviewOwed = new NoReviewOwed({ next: noReviewOwedNext })

/**
 * `review`'s state rule (dogfood-23 owner ruling 6): it runs where
 * {@link features/session-phases!reviewable} holds; while the session
 * awaits close with a gate review standing it is refused with
 * `NoReviewOwed`; in every other state with `WrongState`.
 */
export const reviewState: Rule = (state) =>
  reviewable(state)
    ? []
    : awaitsClose(state)
      ? [noReviewOwed]
      : [new WrongState({ state })]

/**
 * `NoReviewOwed` from the log alone (review finding F2): when the session
 * awaits close, a gate review stands and no re-review after an overrule
 * applies, so Program reports it before any observation, such as Codex's
 * pin check, could fail first. None in every other state; `WrongState`
 * stays with the rest of the state rule.
 */
export const reviewNotOwed = (state: SessionState): ReadonlyArray<Refusal> =>
  awaitsClose(state) && !reviewable(state) ? [noReviewOwed] : []

/**
 * `close`'s gate rule (dogfood-23 owner rulings 7 and 20): for a finished
 * close that awaits close, `GateReviewOwed` naming the gate client while no
 * gate review stands, or with `--without-gate` `NoGateOwed` while one
 * stands; nothing for any other close or state.
 */
export const closeGate =
  (close: SessionClose): Rule =>
  (state) =>
    close.how === CloseKinds.Finished && awaitsClose(state)
      ? gateRefusals(close.withoutGate, gateOwed(state))
      : []

/** The gate's refusal with or without the waiver, as the gate is owed. */
const gateRefusals = (
  withoutGate: boolean,
  owed: boolean,
): ReadonlyArray<Refusal> =>
  withoutGate
    ? owed
      ? []
      : [new NoGateOwed()]
    : owed
      ? [new GateReviewOwed({ gate: legacyPolicy.gate })]
      : []

/**
 * A departure needs a reason, and a reason needs a departure. The reason
 * must be a `ChangeNote` (dogfood-23 owner ruling 3): the facade decodes it
 * so, but a `Review` built in code holds any text, and a blank, multi-line
 * or overlong one is no reason, refused here before anything is staged or
 * admitted rather than when batch I builds `ClientChosen` (correction
 * finding F6).
 */
const reasonRefusals = (
  review: Review,
  chosen: ReviewChoice,
  scheduled: ReviewChoice,
): ReadonlyArray<Refusal> =>
  departs(chosen, scheduled)
    ? Option.exists(review.reason, isChangeNote)
      ? []
      : [new DepartureNeedsReason({ scheduled: recordedChoice(scheduled) })]
    : Option.isSome(review.reason)
      ? [new NoDeparture()]
      : []

/** Whether a reason is a note `tl change` would accept. */
const isChangeNote = Schema.is(ChangeNote)

/** `since-last` needs a usable review on the open session's current line. */
const baseRefusals = (
  chosen: ReviewChoice,
  state: SessionState,
): ReadonlyArray<Refusal> =>
  chosen.scope === ReviewScopes.SinceLast &&
  Option.exists(openSessionOf(state), (session) =>
    Option.isNone(session.lastReview),
  )
    ? [new NoReviewedTree()]
    : []
